-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

delete from public.jobs where job_url_canonical like 'shadow:%';
delete from public.ingest_shadow_keys;
delete from public.ingest_shadow_runs;
insert into public.jobs (source, company_name, title, job_url, job_url_canonical, first_seen_at, description_md) values
  ('greenhouse', 'Acme', 'SWE Intern', 'https://x/s1', 'shadow:1', now() - interval '1 hour', 'd'),
  ('lever', 'Beta', 'Data Intern', 'https://x/s2', 'shadow:2', now() - interval '2 hours', 'd'),
  ('ashby', 'Gamma', 'ML Intern', 'https://x/s3', 'shadow:3', now() - interval '3 hours', null),
  ('simplify', 'Delta', 'QA Intern', 'https://x/s4', 'shadow:4', now() - interval '1 hour', null);

-- Cursor paging: key order, no repeats or gaps.
select results_eq(
  $$ select key from public.ingest_known_postings('shadow:', 2) $$,
  $$ values ('shadow:1'), ('shadow:2') $$,
  'known postings page in key order');
select results_eq(
  $$ select key from public.ingest_known_postings('shadow:2', 2) where key like 'shadow:%' $$,
  $$ values ('shadow:3'), ('shadow:4') $$,
  'the next page starts after the cursor');
select ok((select count(*) from public.ingest_known_postings()) = (select count(*) from public.jobs),
  'with no arguments every posting is returned');
select results_eq(
  $$ select key from public.ingest_active_ats_postings('shadow:', 10) where key like 'shadow:%' $$,
  $$ values ('shadow:1'), ('shadow:2'), ('shadow:3') $$,
  'active ATS postings carry their key and skip list sources');
select results_eq(
  $$ select key from public.ingest_described_keys('shadow:', 10) where key like 'shadow:%' $$,
  $$ values ('shadow:1'), ('shadow:2') $$,
  'described keys page by key');

-- Bounded alert claims: the oldest unalerted postings first, the rest left for the next call.
update public.jobs set alerted_at = now() where alerted_at is null;
update public.jobs set alerted_at = null, first_seen_at = now() - (substr(job_url_canonical, 8) || ' minutes')::interval * 10
  where job_url_canonical in ('shadow:1', 'shadow:2', 'shadow:3');
select public.ingest_claim_alerts(2);
select results_eq(
  $$ select job_url_canonical from public.jobs where job_url_canonical like 'shadow:%' and alerted_at is null $$,
  $$ values ('shadow:1') $$,
  'a call claims at most p_max_jobs postings, oldest first');

select public.ingest_claim_alerts();
select is((select count(*)::int from public.jobs where job_url_canonical like 'shadow:%' and alerted_at is null), 0,
  'the next call claims the rest');
update public.jobs set first_seen_at = now() - (substr(job_url_canonical, 8) || ' hours')::interval
  where job_url_canonical in ('shadow:1', 'shadow:2', 'shadow:3');

-- A shadow run: shadow:1 the Python lane also stored, shadow:9 only the Edge lane found.
create temp table run on commit drop as select * from public.ingest_shadow_start();
select is((select status from public.ingest_shadow_runs where id = (select id from run)), 'running',
  'a started run is running');
select public.ingest_shadow_finish((select id from run), 'succeeded', '{"boards":{"ok":3}}', '[
  {"key":"shadow:1","source":"greenhouse","company_name":"Acme","title":"SWE Intern","hash":"h1","is_new":false},
  {"key":"shadow:9","source":"lever","company_name":"Zeta","title":"Dev Intern","hash":"h9","is_new":true},
  {"key":"shadow:9","source":"lever","company_name":"Zeta","title":"Dev Intern","hash":"h9","is_new":true}
]');
select results_eq(
  $$ select status, seen, new_keys from public.ingest_shadow_runs where id = (select id from run) $$,
  $$ values ('succeeded', 3, 2) $$,
  'finish records the outcome and counts');
select isnt((select wall_ms from public.ingest_shadow_runs where id = (select id from run)), null, 'wall time is recorded');
select is((select count(*)::int from public.ingest_shadow_keys where key like 'shadow:%'), 2, 'keys are stored once each');

update public.ingest_shadow_keys set first_seen_at = now() - interval '2 hours' where key = 'shadow:1';
select public.ingest_shadow_finish((select id from public.ingest_shadow_start()), 'succeeded', '{}',
  '[{"key":"shadow:1","source":"greenhouse","company_name":"Acme","title":"SWE Intern","hash":"h1b","is_new":true}]');
select results_eq(
  $$ select new_when_seen, hash, hash_changed_at is not null, first_seen_at < now() - interval '1 hour'
     from public.ingest_shadow_keys where key = 'shadow:1' $$,
  $$ values (false, 'h1b', true, true) $$,
  'a later sighting keeps first sight and newness, and notes a changed record');

select results_eq(
  $$ select key, found_by from public.ingest_shadow_diff where key like 'shadow:%' order by 1 $$,
  $$ values ('shadow:1', 'both'), ('shadow:2', 'python'), ('shadow:3', 'python'), ('shadow:9', 'edge') $$,
  'the diff pairs both lanes and leaves out list sources');
select is((select edge_lead_s from public.ingest_shadow_diff where key = 'shadow:1'), 3600,
  'edge_lead_s is how much earlier the Edge lane saw it');

-- Backdate the first run so the health view has finished 5-minute slots to check.
update public.ingest_shadow_runs set started_at = now() - interval '12 minutes' where id = (select id from run);
select ok((select sum(runs) from public.ingest_shadow_health where lane = 'boards') = 2, 'health counts runs');
select ok((select sum(missed_slots) from public.ingest_shadow_health where lane = 'boards') >= 1
  and (select sum(slots) - sum(missed_slots) from public.ingest_shadow_health where lane = 'boards') = 1,
  'health counts slots with and without a run');

-- A sharded sweep: a slot counts only when every shard ran.
select public.ingest_shadow_start(0, 2);
update public.ingest_shadow_runs set started_at = now() - interval '22 minutes' where shards = 2;
select ok((select sum(missed_slots) from public.ingest_shadow_health where lane = 'boards') >= 2
  and (select sum(slots) - sum(missed_slots) from public.ingest_shadow_health where lane = 'boards') = 1,
  'a slot with only some shards is missed');
select throws_ok($$ select public.ingest_shadow_start(2, 2) $$, '23514', null, 'a shard must be below the shard count');

-- Lanes: a Workday tier reports on its own cadence, and kept keys can be read back by cursor.
select public.ingest_shadow_start(0, 1, 'workday-cold', 60);
update public.ingest_shadow_runs set started_at = now() - interval '61 minutes' where lane = 'workday-cold';
select results_eq(
  $$ select lane, runs::int from public.ingest_shadow_health where lane = 'workday-cold' $$,
  $$ values ('workday-cold', 1) $$,
  'each lane has its own health rows');
select ok((select sum(slots) from public.ingest_shadow_health where lane = 'workday-cold') between 1 and 2,
  'an hourly lane has hourly slots');
select results_eq(
  $$ select key from public.ingest_shadow_known_keys('shadow:', 1) $$,
  $$ values ('shadow:1') $$,
  'kept keys page by cursor');

-- Service role only.
set local role anon;
select throws_ok($$ select public.ingest_shadow_start() $$, '42501', null, 'anon cannot start a shadow run');
set local role authenticated;
select throws_ok($$ select * from public.ingest_shadow_runs $$, '42501', null, 'users cannot read shadow runs');
select throws_ok($$ select * from public.ingest_shadow_keys $$, '42501', null, 'users cannot read shadow keys');
select throws_ok($$ select * from public.ingest_shadow_diff $$, '42501', null, 'users cannot read the diff');

select * from finish();
rollback;
