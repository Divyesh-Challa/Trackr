-- Shadow lanes for Workday (spec A2, in shadow): each run records its lane and cadence, the health view
-- reports per lane, and the Edge Function can read back every key the shadow has kept (a source lane
-- treats those as stored, so a one-off detail fetch isn't repeated every sweep).

alter table public.ingest_shadow_runs
  add column lane text not null default 'boards',
  add column period_min integer not null default 5 check (period_min > 0);

drop function public.ingest_shadow_start(integer, integer);
create function public.ingest_shadow_start(
  p_shard integer default 0, p_shards integer default 1, p_lane text default 'boards', p_period_min integer default 5
)
returns table (id uuid, started_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  insert into public.ingest_shadow_runs (shard, shards, lane, period_min)
  values (p_shard, p_shards, p_lane, p_period_min)
  returning id, started_at;
$$;

create function public.ingest_shadow_known_keys(p_after text default null, p_limit integer default null)
returns table (key text)
language sql
stable
security definer
set search_path = ''
as $$
  select key from public.ingest_shadow_keys
  where p_after is null or key > p_after
  order by key
  limit p_limit;
$$;

-- One row per lane and UTC day. A lane's slots are its own period (5, 15 or 60 minutes, aligned to the
-- hour); a slot is missed unless every shard of its sweep started a run in it. A run still 'running'
-- 10 minutes after it started was killed (wall-clock or memory limit, or a crash).
drop view public.ingest_shadow_health;
create view public.ingest_shadow_health with (security_invoker = true) as
with runs as (
  select r.*, date_bin(make_interval(mins => r.period_min), r.started_at, timestamptz '2000-01-01') as slot
  from public.ingest_shadow_runs r
),
lanes as (
  select lane, max(period_min) as period_min, min(started_at) as first_run from runs group by lane
),
slots as (
  select l.lane, s.slot,
    (select count(distinct r.shard) from runs r where r.lane = l.lane and r.slot = s.slot)
      >= coalesce((select max(r.shards) from runs r where r.lane = l.lane and r.slot = s.slot), 1) as covered
  from lanes l
  cross join lateral generate_series(
    date_bin(make_interval(mins => l.period_min), l.first_run, timestamptz '2000-01-01'),
    date_bin(make_interval(mins => l.period_min), now(), timestamptz '2000-01-01') - make_interval(mins => l.period_min),
    make_interval(mins => l.period_min)
  ) as s (slot)
),
by_slot as (
  select lane, (slot at time zone 'UTC')::date as day, count(*) as slots, count(*) filter (where not covered) as missed_slots
  from slots group by 1, 2
),
by_run as (
  select
    lane,
    (slot at time zone 'UTC')::date as day,
    count(*) as runs,
    count(*) filter (where status in ('succeeded', 'partial')) as finished,
    count(*) filter (where status = 'partial') as partial,
    count(*) filter (where status = 'failed') as failed,
    count(*) filter (where status = 'running' and started_at < now() - interval '10 minutes') as killed,
    percentile_disc(0.95) within group (order by wall_ms) as p95_wall_ms,
    max(wall_ms) as max_wall_ms
  from runs group by 1, 2
)
select s.lane, s.day, s.slots, s.missed_slots, coalesce(r.runs, 0) as runs, coalesce(r.finished, 0) as finished,
       coalesce(r.partial, 0) as partial, coalesce(r.failed, 0) as failed, coalesce(r.killed, 0) as killed,
       r.p95_wall_ms, r.max_wall_ms
from by_slot s
left join by_run r using (lane, day)
order by s.lane, s.day;

revoke all on public.ingest_shadow_health from public, anon, authenticated;
grant select on public.ingest_shadow_health to service_role;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.ingest_shadow_start(integer, integer, text, integer)',
    'public.ingest_shadow_known_keys(text, integer)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to trackr_ingest, service_role', fn);
  end loop;
end;
$$;

-- Workday tiers (ingest/workday_tenants.yaml: 21 hot, 31 warm, 16 cold). Workday is paced at one request
-- per 2 s per call across all tenants, about 4 s a tenant (2 searches) plus 2 s per detail fetch. Measured
-- live: 19 tenants took 121 s, too near the 150 s wall-clock limit, so each call gets at most 13 tenants
-- (hot 7/7/7, warm 13/8/10, cold 11/5 by company hash). Hot runs at minute 4 of every 5 (minutes 0 to 3
-- are the boards lane's shards), warm at 7/22/37/52, cold at 12 past the hour.
do $$
declare
  j record;
begin
  for j in
    select * from (values
      ('hot', 3, '4-59/5 * * * *'), ('warm', 3, '7-59/15 * * * *'), ('cold', 2, '12 * * * *')
    ) as t (tier, shards, schedule), generate_series(0, t.shards - 1) as shard
  loop
    perform cron.schedule(format('ingest-shadow-workday-%s-%s', j.tier, j.shard), j.schedule, format($job$
      select net.http_post(
        url := u.decrypted_secret,
        headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Content-Type', 'application/json'),
        body := jsonb_build_object('lane', 'workday', 'tier', %L, 'shard', %s, 'shards', %s),
        timeout_milliseconds := 10000
      )
      from vault.decrypted_secrets u, vault.decrypted_secrets s
      where u.name = 'ingest_fast_url' and s.name = 'ingest_cron_secret'
    $job$, j.tier, j.shard, j.shards));
  end loop;
end;
$$;
