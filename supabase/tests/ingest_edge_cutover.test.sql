-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- GitHub-dispatch 5-minute and shadow pg_cron jobs are unscheduled.
select is(
  (select count(*)::int from cron.job where jobname in ('ingest-fast', 'ingest-shadow-workday') or jobname like 'ingest-shadow-%'),
  0,
  'GitHub-dispatch 5-minute and shadow cron jobs are removed');
-- The hourly full pass stays on its GitHub dispatch until it is split to fit an Edge request.
select ok(
  exists (select 1 from cron.job where jobname = 'ingest-jobs'),
  'the GitHub-dispatched hourly ingest-jobs stays scheduled');
select ok(
  not exists (select 1 from cron.job where jobname = 'ingest-full'),
  'ingest-full is not scheduled until the full pass is split to fit an Edge request');

-- Live Edge Function lanes are scheduled.
select is(
  (select count(*)::int from cron.job where jobname in ('ingest-fast-0', 'ingest-fast-1', 'ingest-fast-2', 'ingest-fast-3')),
  4,
  'all 4 staggered fast-lane shards are scheduled');
select is(
  (select schedule from cron.job where jobname = 'ingest-workday'),
  '30 seconds',
  'live Workday queue runs every 30 seconds');

-- ingest_start_run accepts optional initial stats (and zero-arg callers still work).
set local role service_role;
create temp table r1 as select * from public.ingest_start_run('{"lane": "boards", "mode": "fast"}'::jsonb);
create temp table r2 as select * from public.ingest_start_run();
reset role;

select is(
  (select stats->>'lane' from public.ingest_runs where id = (select id from r1)),
  'boards',
  'ingest_start_run stores initial lane metadata');
select is(
  (select stats from public.ingest_runs where id = (select id from r2)),
  '{}'::jsonb,
  'zero-arg ingest_start_run defaults stats to empty jsonb');

-- ingest_runs indexes exist and ingest_finish_run prunes rows older than 30 days.
select has_index('public', 'ingest_runs', 'ingest_runs_started_idx', 'ingest_runs has started_at index');
select has_index('public', 'ingest_runs', 'ingest_runs_finished_ok_idx', 'ingest_runs has finished_at partial index');
insert into public.ingest_runs (started_at, finished_at, status, stats)
values (now() - interval '35 days', now() - interval '35 days', 'succeeded', '{"lane": "boards"}'::jsonb);
set local role service_role;
select public.ingest_finish_run((select id from r1), 'succeeded', 0, 0, 0, '{"lane": "boards", "mode": "fast"}'::jsonb);
reset role;
select is(
  (select count(*)::int from public.ingest_runs where started_at < now() - interval '30 days'),
  0,
  'ingest_finish_run prunes runs older than 30 days');

set local role anon;
select throws_ok($$ select * from public.ingest_start_run() $$, '42501', null, 'anon cannot call ingest_start_run');
set local role authenticated;
select throws_ok($$ select * from public.ingest_start_run() $$, '42501', null, 'authenticated cannot call ingest_start_run');
reset role;

select * from finish();
rollback;
