-- Cut over job ingestion from GitHub Actions onto Supabase Edge Functions:
-- 1. Allow ingest_start_run() to record initial lane/mode metadata so killed workers still attribute
--    to their Edge lane in monitor_checks().
-- 2. Unschedule GitHub-dispatch pg_cron jobs (ingest-fast, ingest-jobs) and shadow jobs
--    (ingest-shadow-*, ingest-shadow-workday).
-- 3. Schedule live Edge lanes: ingest-fast-0..3 (staggered 5-min shards), ingest-workday (30 s queue),
--    and ingest-full (hourly full pass at minute 19, a quiet minute in the 5-min shard cycle).
-- 4. Update monitor_checks() to track live Edge lane health from public.ingest_runs.

-- 1. Optional initial stats on ingest_start_run (zero-arg callers keep working), plus indexes and
--    30-day retention on ingest_runs (replacing ingest_shadow_runs's index and retention).
drop function public.ingest_start_run();
create function public.ingest_start_run(p_stats jsonb default '{}'::jsonb)
returns table (id uuid, started_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  insert into public.ingest_runs (stats) values (coalesce(p_stats, '{}'::jsonb)) returning id, started_at;
$$;

revoke execute on function public.ingest_start_run(jsonb) from public, anon, authenticated;
grant execute on function public.ingest_start_run(jsonb) to trackr_ingest, service_role;

create index if not exists ingest_runs_started_idx on public.ingest_runs (started_at);
create index if not exists ingest_runs_finished_ok_idx on public.ingest_runs (finished_at)
  where status in ('succeeded', 'partial');

create or replace function public.ingest_finish_run(
  p_id uuid,
  p_status text,
  p_inserted integer default 0,
  p_updated integer default 0,
  p_deactivated integer default 0,
  p_stats jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ingest_runs
  set finished_at = now(), status = p_status, inserted = p_inserted, updated = p_updated,
      deactivated = p_deactivated, stats = p_stats
  where id = p_id;

  delete from public.ingest_runs where started_at < now() - interval '30 days';
end;
$$;

-- 2. Unschedule GitHub-dispatch and shadow pg_cron jobs.
select cron.unschedule(jobname)
from cron.job
where jobname in ('ingest-fast', 'ingest-jobs', 'ingest-shadow-workday')
   or jobname like 'ingest-shadow-%';

-- 3. Schedule live Edge lanes.
do $$
declare
  k integer;
begin
  for k in 0..3 loop
    perform cron.schedule(format('ingest-fast-%s', k), format('%s-59/5 * * * *', k), format($job$
      select net.http_post(
        url := u.decrypted_secret,
        headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Content-Type', 'application/json'),
        body := jsonb_build_object('shard', %s, 'shards', 4),
        timeout_milliseconds := 10000
      )
      from vault.decrypted_secrets u, vault.decrypted_secrets s
      where u.name = 'ingest_fast_url' and s.name = 'ingest_cron_secret'
    $job$, k));
  end loop;
end;
$$;

select cron.schedule('ingest-workday', '30 seconds', $job$
  select net.http_post(
    url := replace(u.decrypted_secret, '/ingest-fast', '/ingest-workday'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  )
  from vault.decrypted_secrets u, vault.decrypted_secrets s
  where u.name = 'ingest_fast_url' and s.name = 'ingest_cron_secret'
$job$);

select cron.schedule('ingest-full', '19 * * * *', $job$
  select net.http_post(
    url := replace(u.decrypted_secret, '/ingest-fast', '/ingest-full'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  )
  from vault.decrypted_secrets u, vault.decrypted_secrets s
  where u.name = 'ingest_fast_url' and s.name = 'ingest_cron_secret'
$job$);

-- 4. Update monitor_checks() to read live Edge lane health from public.ingest_runs.
create or replace function public.monitor_checks()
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
  -- Postings kept per source: last 3 runs of each (mode, shard) against its 7-day median. Partitioning
  -- by shard keeps quarter-size fast shards separate from historical whole-sweep runs and from each other.
  ranked as (
    select f.*, coalesce(f.stats->>'shard', '') as shard,
      row_number() over (partition by f.mode, coalesce(f.stats->>'shard', '') order by f.started_at desc) as rn
    from finished f where f.mode in ('fast', 'full') and f.stats->'kept_by_source' is not null
  ),
  sources as (
    select distinct r.mode, r.shard, s.source
    from ranked r, jsonb_object_keys(r.stats->'kept_by_source') as s (source)
  ),
  kept as (
    select s.mode, s.shard, s.source,
      (percentile_cont(0.5) within group (order by coalesce((r.stats->'kept_by_source'->>s.source)::numeric, 0)))::numeric as baseline,
      (percentile_cont(0.5) within group (order by coalesce((r.stats->'kept_by_source'->>s.source)::numeric, 0))
        filter (where r.rn <= 3))::numeric as recent
    from sources s join ranked r on r.mode = s.mode and r.shard = s.shard
    group by 1, 2, 3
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
  edge as (
    select r.stats->>'lane' as lane,
      count(*) filter (where r.started_at > now() - interval '1 hour'
        and (r.status = 'failed' or (r.status = 'running' and r.started_at < now() - interval '10 minutes'))) as bad,
      (extract(epoch from now() - max(r.started_at)) / 60)::numeric as idle_mins
    from public.ingest_runs r
    where r.started_at > now() - interval '24 hours'
      and r.stats->>'lane' is not null
    group by r.stats->>'lane'
  ),
  checks (key, monitor, value, summary) as (
    select 'test', 'test', 1::numeric, 'Test page: the monitors can reach you'
    union all
    select 'ingest_' || s.mode || '_stale', 'ingest_' || s.mode || '_stale', round(s.mins),
      format('The %s ingest last finished %s min ago', s.mode, round(s.mins))
    from stale s
    union all
    select case when k.shard <> '' then 'source_drop:' || k.mode || ':' || k.shard || ':' || k.source
                else 'source_drop:' || k.mode || ':' || k.source end,
      'source_drop',
      round(k.recent / k.baseline, 2),
      case when k.shard <> '' then
        format('%s (%s shard %s) kept %s postings in its last 3 runs, against a 7-day median of %s',
          k.source, k.mode, k.shard, k.recent, k.baseline)
      else
        format('%s (%s runs) kept %s postings in its last 3 runs, against a 7-day median of %s',
          k.source, k.mode, k.recent, k.baseline)
      end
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
    select 'edge_failures:' || e.lane, 'edge_failures', e.bad,
      format('%s %s-lane Edge Function runs failed or were killed in the last hour', e.bad, e.lane)
    from edge e
    union all
    -- Hourly full-pass freshness is already covered by ingest_full_stale (180 min).
    select 'edge_heartbeat:' || e.lane, 'edge_heartbeat', round(e.idle_mins),
      format('The %s lane has not started a run in %s min', e.lane, round(e.idle_mins))
    from edge e where e.lane <> 'full'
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
