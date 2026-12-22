-- Run with: supabase test db
-- The hourly full pass as a queue of Edge-sized steps: one step at a time, claims that fit the worker's
-- budget, killed steps failed and their boards sized up, and a close that closes or strikes postings only
-- where every step covering them finished.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

delete from public.jobs;
delete from public.ingest_runs;
delete from public.ingest_full_passes;
delete from public.ingest_short_links;
update public.ingest_workday_lease set held_until = '-infinity';

-- Tables hold the queue only for the ingest: row level security on, nothing granted to app users.
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relrowsecurity
     and c.relname in ('ingest_full_passes', 'ingest_full_groups', 'ingest_board_sizes', 'ingest_short_links')),
  4, 'the full-pass queue tables have row level security on');
set local role authenticated;
select throws_ok($$ select * from public.ingest_full_groups $$, '42501', null, 'signed-in users cannot read the queue');
select throws_ok($$ select public.ingest_full_next(1000, 60000, 65536, true, 60) $$, '42501', null,
  'signed-in users cannot claim a step');
set local role anon;
select throws_ok($$ select * from public.ingest_board_sizes $$, '42501', null, 'visitors cannot read board sizes');
reset role;

-- Postings the close step judges.
select public.ingest_upsert_jobs('[
  {"source":"simplify","company_name":"Acme","title":"Data Intern","job_url":"https://x/closed","job_url_canonical":"k-closed","terms":[]},
  {"source":"simplify","company_name":"Acme","title":"QA Intern","job_url":"https://x/seen","job_url_canonical":"k-seen","terms":[],
   "description_md":"Test the release builds of the mobile app with the QA team."},
  {"source":"simplify","company_name":"Beta","title":"ML Intern","job_url":"https://x/stale","job_url_canonical":"k-stale","terms":[]},
  {"source":"simplify","company_name":"Gamma","title":"HW Intern","job_url":"https://x/spared","job_url_canonical":"k-spared","terms":[]},
  {"source":"greenhouse","company_name":"Gamma Corp","title":"Firmware Intern","job_url":"https://x/gamma-closed","job_url_canonical":"k-gamma-closed","terms":[]},
  {"source":"simplify","company_name":"Epsilon","title":"SWE Intern","job_url":"https://x/held","job_url_canonical":"k-held","terms":[]}
]'::jsonb);
-- k-seen was written by a step this pass; the rest were last seen an hour ago.
update public.jobs set last_seen_at = now() - interval '1 hour' where job_url_canonical <> 'k-seen';

select ok(public.ingest_full_tick(), 'with no pass this hour, a step is ready');

set local role service_role;
select is(public.ingest_full_next(1000, 60000, 65536, false, 60), null, 'a worker that already ran a step gets no lists step');
create temp table lists_step as select public.ingest_full_next(1000, 60000, 65536, true, 60) as s;
reset role;
select is((select s->>'step' from lists_step), 'lists', 'a fresh worker gets the lists step');
select is((select (s->'sizes'->>'greenhouse:andurilindustries')::int from lists_step), 46193,
  'the lists step gets each board''s measured size');
select is(
  (select stats->>'mode' || '/' || status from public.ingest_runs where id = (select (s->>'run_id')::uuid from lists_step)),
  'full-step/running', 'the step''s run is recorded as running');

set local role service_role;
select is(public.ingest_full_next(1000, 60000, 65536, true, 60), null, 'one step runs at a time');
reset role;
select ok(not public.ingest_full_tick(), 'the cron calls nothing while a step runs');

set local role service_role;
select public.ingest_full_stage(
  (select (s->>'run_id')::uuid from lists_step), 'succeeded', '{"listed": 3, "failed_companies": ["Epsilon"]}',
  array['simplify'], array['k-closed', 'k-seen', 'k-gamma-closed'],
  '[{"seq":0,"cost_ms":500,"wall_ms":100,"boards":[{"company":"Acme","ats":"greenhouse","slug":"acme"}],"records":[]},
    {"seq":1,"cost_ms":300,"wall_ms":100,"boards":[{"company":"Gamma Corp","ats":"greenhouse","slug":"gamma"}],
     "records":[{"company_name":"Gamma","job_url_canonical":"k-gamma"}]},
    {"seq":2,"cost_ms":10,"wall_ms":100,"kb":60000,"boards":[{"company":"Beta Labs","ats":"lever","slug":"beta"}],
     "records":[{"company_name":"Beta","job_url_canonical":"k-beta"}]},
    {"seq":3,"cost_ms":5,"wall_ms":100,"kb":10000,"boards":[{"company":"Delta","ats":"lever","slug":"delta"}],"records":[]}]',
  '{"https://bit.ly/x": "https://jobs.lever.co/acme/1"}');
reset role;
select is((select status from public.ingest_full_passes), 'boards', 'staging the lists moves the pass to its boards');
select is(
  (select status || '/' || (stats->>'step') || '/' || (stats->>'listed')
   from public.ingest_runs where id = (select (s->>'run_id')::uuid from lists_step)),
  'succeeded/lists/3', 'the lists step''s run is finished with its stats, keeping its step');
select is((select resolved from public.ingest_short_links where url = 'https://bit.ly/x'), 'https://jobs.lever.co/acme/1',
  'newly resolved short links are kept for the next pass');

-- Claims: the heaviest group first; more only while the estimates fit; a fresh worker claims at least one.
set local role service_role;
create temp table step1 as select public.ingest_full_next(600, 60000, 65536, false, 60) as s;
reset role;
select is((select jsonb_path_query_array(s, '$.groups[*].seq') from step1), '[0]'::jsonb,
  'a 600 ms budget claims the 500 ms group, not the 300 ms one after it');
set local role service_role;
select public.ingest_full_done((select (s->>'run_id')::uuid from step1), 'succeeded', 0, 1, 0,
  '{"ok_sources": ["greenhouse"], "failed_companies": [], "kept_by_source": {"greenhouse": 2}, "kept": 2}',
  '{"greenhouse:acme": 120}');
reset role;
select is((select status || '/' || records::text from public.ingest_full_groups where seq = 0), 'done/[]',
  'a finished step''s groups are done and their records dropped');
select is((select kb from public.ingest_board_sizes where board = 'greenhouse:acme'), 120,
  'a finished step records each board''s measured size');

set local role service_role;
create temp table step2_warm as select public.ingest_full_next(100, 60000, 65536, false, 60) as s;
reset role;
select is((select s from step2_warm), null, 'a worker that already ran a step claims nothing over its budget');
select is((select count(*)::int from public.ingest_runs where status = 'running'), 0,
  'a claim of nothing starts no run');
set local role service_role;
create temp table step2 as select public.ingest_full_next(100, 60000, 65536, true, 60) as s;
reset role;
select is((select jsonb_path_query_array(s, '$.groups[*].seq') from step2), '[1]'::jsonb,
  'a fresh worker still claims a group over its budget, alone');

-- The step's worker is stopped: its lease runs out without a finish.
update public.ingest_runs set stats = stats || jsonb_build_object('lease_until', now() - interval '1 second')
where id = (select (s->>'run_id')::uuid from step2);
select ok(public.ingest_full_tick(), 'once a stopped step''s lease runs out, the next step is ready');
select is((select status from public.ingest_runs where id = (select (s->>'run_id')::uuid from step2)), 'failed',
  'the stopped step''s run is failed');
select is((select status from public.ingest_full_groups where seq = 1), 'failed', 'the stopped step''s group is failed');
select is((select kb from public.ingest_board_sizes where board = 'greenhouse:gamma'), 8192,
  'a stopped step''s boards are sized up so the next pass gives them room');

set local role service_role;
create temp table step3 as select public.ingest_full_next(1000, 60000, 65536, false, 60) as s;
select public.ingest_full_done((select (s->>'run_id')::uuid from step3), 'succeeded', 0, 0, 0,
  '{"ok_sources": [], "failed_companies": [], "kept_by_source": {"simplify": 1}, "kept": 1}', '{}');
create temp table step4 as select public.ingest_full_next(1000, 60000, 65536, false, 60) as s;
select public.ingest_full_done((select (s->>'run_id')::uuid from step4), 'succeeded', 0, 0, 0,
  '{"ok_sources": [], "failed_companies": [], "kept_by_source": {}, "kept": 0}', '{}');
reset role;
select is((select jsonb_path_query_array(s, '$.groups[*].seq') from step3), '[2]'::jsonb,
  'a step reads at most 64 MB of JSON: the 60,000 KB group, not the 10,000 KB one after it');
select is((select jsonb_path_query_array(s, '$.groups[*].seq') from step4), '[3]'::jsonb, 'the last group is claimed');

-- No group is left, so the next tick closes the pass.
select ok(not public.ingest_full_tick(), 'after the close nothing is ready until the next hour');
select is(
  (select status || '/' || (stats->>'complete') || '/' || (stats->'kept_by_source')::text
   from public.ingest_runs where stats->>'step' = 'close'),
  'partial/false/{"simplify": 1, "greenhouse": 2}',
  'the close records one partial full run with every finished step''s kept postings');
select is((select is_active from public.jobs where job_url_canonical = 'k-closed'), false,
  'a posting a list closed and no step saw is deactivated');
select is((select is_active from public.jobs where job_url_canonical = 'k-seen'), true,
  'a posting a list closed but a step saw this pass stays open');
-- Gamma's step was stopped, so no step read Gamma's board: it may still list the role another list closed.
select is((select is_active from public.jobs where job_url_canonical = 'k-gamma-closed'), true,
  'a posting a list closed stays open while its company''s group did not finish');
select is((select missed_runs from public.jobs where job_url_canonical = 'k-stale'), 1,
  'a posting no step saw gets a strike');
select is((select missed_runs from public.jobs where job_url_canonical = 'k-spared'), 0,
  'companies of a group whose step failed are spared from the strike');
select is((select missed_runs from public.jobs where job_url_canonical = 'k-held'), 0,
  'companies whose postings the lists step held back are spared from the strike');

set local role service_role;
select is(
  (select array_agg(key order by key) from public.ingest_described_among(array['k-seen', 'k-stale', 'k-none'])),
  array['k-seen'], 'only the asked postings that have a description are named');

-- A board step takes the Workday lease only when no Workday sweep holds it.
select ok(public.ingest_workday_lease_take(30), 'a free Workday lease is taken');
select ok(not public.ingest_workday_lease_take(30), 'a held Workday lease is not taken again');
reset role;

select * from finish();
rollback;
