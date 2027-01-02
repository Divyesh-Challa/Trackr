-- Run with: supabase test db
-- The full pass's minute tick and step claim find the lane's steps and open groups through indexes, and
-- its hourly close finds a pass's steps, never by reading ingest_runs or ingest_full_groups whole. Those
-- whole-table reads, every minute, spent the free-plan database's disk IO budget until it stalled
-- (January 2027).
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

delete from public.ingest_runs;
delete from public.ingest_full_passes;

-- Production's volume on 2027-01-02: 45,667 runs over 30 days with about 800 bytes of stats each, and a
-- day of passes with 33,294 groups. The planner chooses by size, so a small table would be read whole
-- with or without an index.
create temp table pad as select jsonb_build_object(
  'kept_by_source', (select jsonb_object_agg('source_' || i, i * 7) from generate_series(1, 18) i),
  'ok_sources', (select jsonb_agg('greenhouse:company-' || i) from generate_series(1, 12) i),
  'errors', '[]'::jsonb) as p;
-- The boards lane: 4 shards every 5 minutes.
insert into public.ingest_runs (started_at, finished_at, status, stats)
select t, t + interval '8 seconds', 'succeeded',
  (select p from pad) || jsonb_build_object('mode', 'fast', 'lane', 'boards', 'shard', (i % 4) || '/4')
from generate_series(1, 30 * 700) i, lateral (select now() - (i * interval '30 days' / (30 * 700)) as t) x;
-- The workday lane, whose runs are mostly left running.
insert into public.ingest_runs (started_at, finished_at, status, stats)
select t, case when i % 5 = 0 then t + interval '46 seconds' end, case when i % 5 = 0 then 'succeeded' else 'running' end,
  (select p from pad) || jsonb_build_object('mode', 'workday', 'lane', 'workday')
from generate_series(1, 9000) i, lateral (select now() - (i * interval '30 days' / 9000) as t) x;
-- The full lane: 24 passes a day of 21 steps each.
insert into public.ingest_runs (started_at, finished_at, status, stats)
select t, t + interval '80 seconds', 'succeeded',
  (select p from pad) || jsonb_build_object('mode', 'full-step', 'lane', 'full',
    'step', case when i % 21 = 0 then 'lists' else 'boards' end, 'pass', md5((i / 21)::text)::uuid)
from generate_series(1, 30 * 24 * 21) i, lateral (select now() - (i * interval '30 days' / (30 * 24 * 21)) as t) x;
-- A day of passes: 23 closed, and this hour's staging its boards with half its groups still queued.
insert into public.ingest_full_passes (id, started_at, status, closed_at)
select md5('pass' || h)::uuid, date_trunc('hour', now()) - h * interval '1 hour',
  case when h = 0 then 'boards' else 'closed' end,
  case when h > 0 then date_trunc('hour', now()) - h * interval '1 hour' + interval '50 minutes' end
from generate_series(0, 23) h;
insert into public.ingest_full_groups (pass_id, seq, cost_ms, wall_ms, kb, boards, records, status)
select md5('pass' || h)::uuid, s, 40, 900, 64,
  jsonb_build_array(jsonb_build_object('ats', 'greenhouse', 'slug', 'co' || s, 'company', 'Company ' || s)),
  '[]', case when h = 0 and s > 700 then 'queued' else 'done' end
from generate_series(0, 23) h, generate_series(1, 1387) s;
analyze public.ingest_runs;
analyze public.ingest_full_groups;
analyze public.ingest_full_passes;

-- Whole-table reads of ingest_runs and ingest_full_groups by this transaction so far.
create temp table seen (relname name primary key, seq_scan bigint);
create function pg_temp.scans_since(p_rel name) returns bigint language sql as $$
  select s.seq_scan - coalesce((select seen.seq_scan from seen where seen.relname = p_rel), 0)
  from pg_stat_xact_user_tables s where s.schemaname = 'public' and s.relname = p_rel;
$$;
create function pg_temp.mark() returns void language sql as $$
  delete from seen;
  insert into seen select s.relname, s.seq_scan from pg_stat_xact_user_tables s
  where s.schemaname = 'public' and s.relname in ('ingest_runs', 'ingest_full_groups');
$$;

select pg_temp.mark();
select public.ingest_full_tick();
select is(pg_temp.scans_since('ingest_runs'), 0::bigint, 'the minute tick reads no whole ingest_runs');
select is(pg_temp.scans_since('ingest_full_groups'), 0::bigint, 'the minute tick reads no whole ingest_full_groups');

select pg_temp.mark();
set local role service_role;
select public.ingest_full_next(1000, 60000, 65536, false, 60);
reset role;
select is(pg_temp.scans_since('ingest_runs'), 0::bigint, 'a step claim reads no whole ingest_runs');
select is(pg_temp.scans_since('ingest_full_groups'), 0::bigint, 'a step claim reads no whole ingest_full_groups');

select pg_temp.mark();
select public.ingest_full_close(md5('pass0')::uuid);
select is(pg_temp.scans_since('ingest_runs'), 0::bigint, 'the hourly close reads no whole ingest_runs');

select * from finish();
rollback;
