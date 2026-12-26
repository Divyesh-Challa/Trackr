-- Free-plan load fix: the 5-minute monitor_tick wrote about 45 MB of temp files a run and kept the Nano
-- server swapping. Two causes lived in monitor_checks(): the speed check aggregated and sorted every job
-- to find each company's first sighting, and the Supabase cron history grew without bound.

-- 1. Indexes behind the bounded speed check: the 24-hour window, and the per-company first-sighting probe.
create index if not exists jobs_first_seen_idx on public.jobs (first_seen_at);
create index if not exists jobs_company_first_seen_idx on public.jobs (lower(company_name), first_seen_at);

-- 2. monitor_checks(), identical except for the `lags` check.
create or replace function public.monitor_checks()
returns table (key text, monitor text, breached boolean, value numeric, threshold numeric, summary text)
language sql
stable
security definer
set search_path = ''
as $$
  with m as (select * from public.monitors where enabled),
  finished as not materialized (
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
  -- Not materialized, so the 7 days of runs are read in place instead of written out as a temp file.
  runs as not materialized (
    select f.started_at, f.stats->>'mode' as mode, coalesce(f.stats->>'shard', '') as shard,
      f.stats->'kept_by_source' as kbs
    from public.ingest_runs f
    where f.status in ('succeeded', 'partial') and f.started_at > now() - interval '7 days'
      and f.stats->>'mode' in ('fast', 'full') and f.stats->'kept_by_source' is not null
  ),
  -- Each source's kept count per run, tallied by value: a source missing from a run kept 0 there.
  present as (
    select r.mode, r.shard, e.key as source, e.value::numeric as v, count(*) as c
    from runs r, jsonb_each_text(r.kbs) as e
    group by 1, 2, 3, 4
  ),
  sources as (select distinct p.mode, p.shard, p.source from present p),
  hist as (
    select p.mode, p.shard, p.source, p.v, p.c from present p
    union all
    select p.mode, p.shard, p.source, 0::numeric, t.n - sum(p.c)
    from present p join (select r.mode, r.shard, count(*) as n from runs r group by 1, 2) t using (mode, shard)
    group by p.mode, p.shard, p.source, t.n
    having t.n - sum(p.c) > 0
  ),
  -- The 7-day median from those tallies, so nothing sorts a row per run and source. With n runs,
  -- percentile_cont(0.5) averages the values ranked (n-1)/2 + 1 and n/2 + 1 (integer division).
  cum as (
    select h.*, (sum(h.c) over w)::bigint as upto,
      (sum(h.c) over (partition by h.mode, h.shard, h.source))::bigint as n
    from hist h
    window w as (partition by h.mode, h.shard, h.source order by h.v)
  ),
  baseline as (
    select c.mode, c.shard, c.source,
      trim_scale(((min(c.v) filter (where c.upto >= (c.n - 1) / 2 + 1)) + (min(c.v) filter (where c.upto >= c.n / 2 + 1))) / 2) as baseline
    from cum c group by 1, 2, 3
  ),
  groups as (select distinct r.mode, r.shard from runs r),
  last3 as (
    select g.mode, g.shard, l.kbs
    from groups g cross join lateral (
      select r.kbs from runs r where r.mode = g.mode and r.shard = g.shard order by r.started_at desc limit 3
    ) l
  ),
  recent as (
    select s.mode, s.shard, s.source,
      (percentile_cont(0.5) within group (order by coalesce((l.kbs->>s.source)::numeric, 0)))::numeric as recent
    from sources s join last3 l on l.mode = s.mode and l.shard = s.shard
    group by 1, 2, 3
  ),
  kept as (
    select b.mode, b.shard, b.source, b.baseline, r.recent
    from baseline b join recent r using (mode, shard, source)
  ),
  -- A posting counts only when its company was already being watched before it was posted: some other job
  -- of the company was first seen earlier. An existence probe on jobs_company_first_seen_idx stops at the
  -- first hit, so no all-jobs aggregate is built or sorted on disk each run.
  lags as (
    select extract(epoch from j.first_seen_at - j.posted_at) / 60 as mins
    from public.jobs j
    where j.first_seen_at > now() - interval '24 hours'
      and j.source in ('greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'recruitee')
      and j.first_seen_at >= j.posted_at
      and j.first_seen_at <= j.posted_at + interval '24 hours'
      and (j.posted_at at time zone 'UTC')::time <> '00:00'
      and exists (
        select 1 from public.jobs w
        where lower(w.company_name) = lower(j.company_name) and w.first_seen_at < j.posted_at
      )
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
  -- Database size in MB, what Supabase Free's 500 MB cap is measured against.
  dbsize as (select round(pg_database_size(current_database()) / 1048576.0) as mb),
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
    union all
    select 'db_size', 'db_size', d.mb,
      format('The database is %s MB of the 500 MB Supabase Free limit', d.mb)
    from dbsize d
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

-- 3. Retention for the cron run history, which was 83 MB of a 222 MB database. Three days is enough to
--    debug a failed job; the daily job keeps it there.
create function public.prune_cron_history(p_keep interval default interval '3 days')
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare n bigint;
begin
  delete from cron.job_run_details d where coalesce(d.end_time, d.start_time) < now() - p_keep;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.prune_cron_history(interval) from public, anon, authenticated;
grant execute on function public.prune_cron_history(interval) to service_role;

select cron.schedule('prune-cron-history', '17 3 * * *', 'select public.prune_cron_history()');
select public.prune_cron_history();
