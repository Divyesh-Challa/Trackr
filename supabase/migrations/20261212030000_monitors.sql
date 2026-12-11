-- Monitors that page the operator (E3). The `monitor` Edge Function runs every 5 minutes: monitor_tick()
-- evaluates every check, opens an incident for each new breach, resolves incidents whose check passes
-- again, and returns what to page. The function pushes those pages to every device of each user with an
-- `ops_pager` flag override. All of it is service role only.

-- 1. Thresholds, one row per monitor. A disabled row never breaches. A disabled row keyed by a check's
--    full key (`edge_heartbeat:boards`) mutes just that subject. `test` breaches whenever it is enabled,
--    so turning it on proves the page reaches you.
create table public.monitors (
  key text primary key,
  enabled boolean not null default true,
  threshold numeric not null,
  note text not null
);

insert into public.monitors (key, enabled, threshold, note) values
  ('test', false, 0, 'Breaches while enabled; use it to check that pages arrive'),
  ('ingest_fast_stale', true, 30, 'Minutes since the last finished 5-minute (fast) ingest run'),
  ('ingest_full_stale', true, 180, 'Minutes since the last finished hourly (full) ingest run'),
  ('source_drop', true, 0.5, 'A source''s postings in the last 3 runs (median) fell below this share of its 7-day median (sources with a median of 10 or more)'),
  ('latency_p50', true, 45, 'Median minutes from a posting going live to Trackr seeing it, last 24h (10+ samples)'),
  ('latency_p90', true, 120, '90th percentile of the same, last 24h (10+ samples)'),
  ('push_failures', true, 5, 'Alert pushes that failed (not expired subscriptions) in the last hour'),
  ('ai_spend_day', true, 5, 'AI spend in USD since midnight UTC'),
  ('stripe_webhook_errors', true, 1, 'Stripe webhook events that failed to apply in the last hour'),
  ('edge_failures', true, 3, 'Failed or killed Edge Function ingest runs per lane in the last hour'),
  ('edge_heartbeat', true, 15, 'Minutes since an ingest lane that ran in the last 24 hours last started a run'),
  ('edge_heartbeat:workday-hot', false, 0, 'Retired lane (replaced by the workday queue, #138)'),
  ('edge_heartbeat:workday-warm', false, 0, 'Retired lane (replaced by the workday queue, #138)');

-- 2. Errors that have no run table of their own (today: Stripe webhook failures).
create table public.monitor_errors (
  id bigint generated always as identity primary key,
  source text not null check (source in ('stripe_webhook')),
  message text not null check (length(message) <= 500),
  created_at timestamptz not null default now()
);
create index monitor_errors_source_created_idx on public.monitor_errors (source, created_at);

-- 3. One incident per breach, from first breach until the check passes again.
create table public.monitor_incidents (
  id bigint generated always as identity primary key,
  key text not null,
  summary text not null,
  opened_at timestamptz not null default now(),
  last_paged_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index monitor_incidents_open_key on public.monitor_incidents (key) where resolved_at is null;
create index monitor_incidents_opened_idx on public.monitor_incidents (opened_at);

alter table public.monitors enable row level security;
alter table public.monitor_errors enable row level security;
alter table public.monitor_incidents enable row level security;
revoke all on public.monitors, public.monitor_errors, public.monitor_incidents from public, anon, authenticated;
grant select, insert, update on public.monitors to service_role;
grant select, insert on public.monitor_errors to service_role;
grant select on public.monitor_incidents to service_role;

-- The `ops_pager` flag stays off globally; a per-user override marks who gets pages.
insert into public.feature_flags (key, enabled, rollout_percent, note)
values ('ops_pager', false, 0, 'Override per user: that user''s devices get monitor pages')
on conflict (key) do nothing;

-- 4. Every check, breached or not. `key` is the incident key (a monitor, or monitor:subject).
create function public.monitor_checks()
returns table (key text, monitor text, breached boolean, value numeric, threshold numeric, summary text)
language sql
stable
security definer
set search_path = ''
as $$
  with m as (select * from public.monitors where enabled),
  finished as (
    select r.started_at, r.finished_at, r.stats->>'mode' as mode, r.stats
    from public.ingest_runs r
    where r.status in ('succeeded', 'partial') and r.started_at > now() - interval '7 days'
  ),
  -- Ingest freshness.
  stale as (
    select mode, (extract(epoch from now() - max(finished_at)) / 60)::numeric as mins
    from finished where mode in ('fast', 'full') group by mode
  ),
  -- Postings kept per source: last 3 runs of each mode against the 7-day median. A source missing
  -- from a run's counts kept 0 there.
  ranked as (
    select f.*, row_number() over (partition by f.mode order by f.started_at desc) as rn
    from finished f where f.mode in ('fast', 'full') and f.stats->'kept_by_source' is not null
  ),
  sources as (select distinct r.mode, s.source from ranked r, jsonb_object_keys(r.stats->'kept_by_source') as s (source)),
  kept as (
    select s.mode, s.source,
      (percentile_cont(0.5) within group (order by coalesce((r.stats->'kept_by_source'->>s.source)::numeric, 0)))::numeric as baseline,
      (percentile_cont(0.5) within group (order by coalesce((r.stats->'kept_by_source'->>s.source)::numeric, 0))
        filter (where r.rn <= 3))::numeric as recent
    from sources s join ranked r on r.mode = s.mode
    group by 1, 2
  ),
  -- Speed, as in feed_pulse but over the last 24 hours, and like lib/speed.ts only gaps up to a day
  -- (a longer gap is an older posting we just started watching, not a slow sweep).
  watched as (
    select lower(company_name) as company, min(first_seen_at) as since from public.jobs group by 1
  ),
  lags as (
    select extract(epoch from j.first_seen_at - j.posted_at) / 60 as mins
    from public.jobs j
    join watched w on w.company = lower(j.company_name)
    where j.first_seen_at > now() - interval '24 hours'
      and j.source in ('greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'recruitee')
      and j.posted_at > w.since
      and j.first_seen_at >= j.posted_at
      and j.first_seen_at <= j.posted_at + interval '24 hours'
      and (j.posted_at at time zone 'UTC')::time <> '00:00'
  ),
  speed as (
    select count(*) as n,
      percentile_cont(0.5) within group (order by mins) as p50,
      percentile_cont(0.9) within group (order by mins) as p90
    from lags
  ),
  shadow as (
    select r.lane,
      count(*) filter (where r.started_at > now() - interval '1 hour'
        and (r.status = 'failed' or (r.status = 'running' and r.started_at < now() - interval '10 minutes'))) as bad,
      (extract(epoch from now() - max(r.started_at)) / 60)::numeric as idle_mins
    from public.ingest_shadow_runs r
    where r.started_at > now() - interval '24 hours'
    group by r.lane
  ),
  checks (key, monitor, value, summary) as (
    select 'test', 'test', 1::numeric, 'Test page: the monitors can reach you'
    union all
    select 'ingest_' || s.mode || '_stale', 'ingest_' || s.mode || '_stale', round(s.mins),
      format('The %s ingest last finished %s min ago', s.mode, round(s.mins))
    from stale s
    union all
    select 'source_drop:' || k.mode || ':' || k.source, 'source_drop',
      round(k.recent / k.baseline, 2),
      format('%s (%s runs) kept %s postings in its last 3 runs, against a 7-day median of %s',
        k.source, k.mode, k.recent, k.baseline)
    from kept k where k.baseline >= 10
    union all
    select 'latency_p50', 'latency_p50', round(s.p50::numeric),
      format('Median time to see a new posting is %s min over %s postings (24h)', round(s.p50::numeric), s.n)
    from speed s where s.n >= 10
    union all
    select 'latency_p90', 'latency_p90', round(s.p90::numeric),
      format('90th-percentile time to see a new posting is %s min over %s postings (24h)', round(s.p90::numeric), s.n)
    from speed s where s.n >= 10
    union all
    select 'push_failures', 'push_failures', coalesce(sum((f.stats->'alerts'->>'failed')::numeric), 0),
      format('%s alert pushes failed in the last hour', coalesce(sum((f.stats->'alerts'->>'failed')::numeric), 0))
    from finished f where f.started_at > now() - interval '1 hour'
    union all
    select 'ai_spend_day', 'ai_spend_day', round(coalesce(sum(u.cost_usd), 0), 2),
      format('AI spend today (UTC) is $%s', round(coalesce(sum(u.cost_usd), 0), 2))
    from public.ai_usage u where u.created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'
    union all
    select 'stripe_webhook_errors', 'stripe_webhook_errors', count(*),
      format('%s Stripe webhook events failed in the last hour%s', count(*), coalesce('; latest: ' || max(e.message), ''))
    from public.monitor_errors e where e.source = 'stripe_webhook' and e.created_at > now() - interval '1 hour'
    union all
    select 'edge_failures:' || s.lane, 'edge_failures', s.bad,
      format('%s %s-lane Edge Function runs failed or were killed in the last hour', s.bad, s.lane)
    from shadow s
    union all
    select 'edge_heartbeat:' || s.lane, 'edge_heartbeat', round(s.idle_mins),
      format('The %s lane has not started a run in %s min', s.lane, round(s.idle_mins))
    from shadow s
  )
  select c.key, c.monitor,
    case
      when c.monitor = 'test' then true
      -- A share below the threshold breaches; every other monitor breaches at or above it.
      when c.monitor = 'source_drop' then c.value < m.threshold
      else c.value >= m.threshold
    end,
    c.value, m.threshold, c.summary
  from checks c join m on m.key = c.monitor
  where not exists (select 1 from public.monitors x where x.key = c.key and x.key <> c.monitor and not x.enabled);
$$;

-- 5. Opens, re-pages (every p_repage while still breached) and resolves incidents; returns the pages.
create function public.monitor_tick(p_repage interval default interval '6 hours')
returns table (key text, kind text, summary text)
language sql
security definer
set search_path = ''
as $$
  -- Keep 90 days of history.
  delete from public.monitor_incidents i where i.resolved_at < now() - interval '90 days';
  delete from public.monitor_errors e where e.created_at < now() - interval '90 days';

  with breach as (
    select c.key, c.summary from public.monitor_checks() c where c.breached
  ),
  resolved as (
    update public.monitor_incidents i set resolved_at = now()
    where i.resolved_at is null and not exists (select 1 from breach b where b.key = i.key)
    returning i.key, i.summary
  ),
  repaged as (
    update public.monitor_incidents i set last_paged_at = now(), summary = b.summary
    from breach b
    where i.key = b.key and i.resolved_at is null and i.last_paged_at < now() - p_repage
    returning i.key, i.summary
  ),
  opened as (
    insert into public.monitor_incidents (key, summary)
    select b.key, b.summary from breach b
    where not exists (select 1 from public.monitor_incidents i where i.key = b.key and i.resolved_at is null)
    returning key, summary
  )
  select o.key, 'open', o.summary from opened o
  union all select r.key, 'repage', r.summary from repaged r
  union all select r.key, 'resolved', r.summary from resolved r;
$$;

-- 6. Devices of every user with an ops_pager override.
create function public.monitor_pager_subscriptions()
returns table (endpoint text, p256dh text, auth text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.endpoint, s.p256dh, s.auth
  from public.push_subscriptions s
  join public.feature_flag_overrides o on o.user_id = s.user_id and o.key = 'ops_pager' and o.enabled;
$$;

revoke execute on function public.monitor_checks(), public.monitor_tick(interval), public.monitor_pager_subscriptions()
  from public, anon, authenticated;
grant execute on function public.monitor_checks(), public.monitor_tick(interval), public.monitor_pager_subscriptions()
  to service_role;

-- 7. Every 5 minutes, to the monitor function (the same project URL as ingest-fast).
select cron.schedule('monitor', '*/5 * * * *', $job$
  select net.http_post(
    url := replace(u.decrypted_secret, '/ingest-fast', '/monitor'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  )
  from vault.decrypted_secrets u, vault.decrypted_secrets s
  where u.name = 'ingest_fast_url' and s.name = 'ingest_cron_secret'
$job$);
