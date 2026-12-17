-- Run with: supabase test db
-- Closing Workday roles whose page is gone: which postings are due a page check, and the two-miss rule.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

delete from public.ingest_workday_pages;
update public.ingest_workday_lease set held_until = '-infinity';

-- Workday-lane postings first seen 3 days, 2 days and 1 hour ago, a closed one, and a board posting.
insert into public.jobs (id, source, source_id, company_name, title, job_url, job_url_canonical, first_seen_at, is_active) values
  ('00000000-0000-0000-0000-00000000aa01', 'workday', 'R1', 'CIBC', 'Data Analyst Co-op',
   'https://cibc.wd3.myworkdayjobs.com/campus/job/Toronto-ON/Data-Analyst-Co-op_R1', 'workday:cibc:r1', now() - interval '3 days', true),
  ('00000000-0000-0000-0000-00000000aa02', 'workday', 'R2', 'CIBC', 'Analyst, National Accounts',
   'https://cibc.wd3.myworkdayjobs.com/campus/job/Toronto-ON/Analyst--National-Accounts_R2', 'workday:cibc:r2', now() - interval '2 days', true),
  ('00000000-0000-0000-0000-00000000aa03', 'workday', 'R3', 'RBC', 'Summer 2027 Technology Co-op',
   'https://rbc.wd3.myworkdayjobs.com/RBCEARLYTALENT1/job/Toronto/Technology-Co-op_R3', 'workday:rbc:r3', now() - interval '1 hour', true),
  ('00000000-0000-0000-0000-00000000aa04', 'workday', 'R4', 'RBC', 'Summer 2027 Risk Co-op',
   'https://rbc.wd3.myworkdayjobs.com/RBCEARLYTALENT1/job/Toronto/Risk-Co-op_R4', 'workday:rbc:r4', now() - interval '5 days', false),
  ('00000000-0000-0000-0000-00000000aa05', 'greenhouse', '5', 'Acme', 'Software Intern',
   'https://boards.greenhouse.io/acme/jobs/5', 'greenhouse:5', now() - interval '5 days', true);

select is_empty(
  $$ select * from public.ingest_workday_pages_due(5, 1440) $$,
  'without the Workday lease nothing is due');

update public.ingest_workday_lease set held_until = now() + interval '2 minutes';
select results_eq(
  $$ select job_id::text from public.ingest_workday_pages_due(1, 1440) $$,
  $$ values ('00000000-0000-0000-0000-00000000aa01') $$,
  'the longest-overdue Workday posting comes first, up to the limit');
select results_eq(
  $$ select job_id::text, job_url from public.ingest_workday_pages_due(5, 1440) $$,
  $$ values ('00000000-0000-0000-0000-00000000aa02', 'https://cibc.wd3.myworkdayjobs.com/campus/job/Toronto-ON/Analyst--National-Accounts_R2') $$,
  'a posting seen under a day ago, a closed one and a board posting are not due, and a checked one waits');
select ok(
  (select due_at between now() + interval '1439 minutes' and now() + interval '1441 minutes'
   from public.ingest_workday_pages where job_id = '00000000-0000-0000-0000-00000000aa01'),
  'a claimed posting is due again a period later');

-- A page Workday says is gone: one miss keeps the posting and checks it again an hour later.
select is(
  public.ingest_workday_pages_checked(
    '[{"job_id": "00000000-0000-0000-0000-00000000aa01", "found": true},
      {"job_id": "00000000-0000-0000-0000-00000000aa02", "found": false}]', 60),
  0, 'one miss closes nothing');
select ok((select is_active from public.jobs where id = '00000000-0000-0000-0000-00000000aa02'), 'after one miss the posting stays listed');
select results_eq(
  $$ select misses, due_at between now() + interval '59 minutes' and now() + interval '61 minutes'
     from public.ingest_workday_pages where job_id = '00000000-0000-0000-0000-00000000aa02' $$,
  $$ values (1, true) $$,
  'a miss is counted and checked again after the retry interval');
select ok(
  (select due_at > now() + interval '23 hours' from public.ingest_workday_pages where job_id = '00000000-0000-0000-0000-00000000aa01'),
  'a found page keeps its next check a period away');

-- The retry interval passes: the posting with a miss goes ahead of one overdue longer.
update public.ingest_workday_pages set due_at = now() - interval '1 minute';
update public.ingest_workday_pages set due_at = now() - interval '1 day' where job_id = '00000000-0000-0000-0000-00000000aa01';
select results_eq(
  $$ select job_id::text from public.ingest_workday_pages_due(1, 1440) $$,
  $$ values ('00000000-0000-0000-0000-00000000aa02') $$,
  'a posting waiting to confirm a miss is checked first');

select is(
  public.ingest_workday_pages_checked('[{"job_id": "00000000-0000-0000-0000-00000000aa02", "found": null}]', 60),
  0, 'no answer closes nothing');
select is((select misses from public.ingest_workday_pages where job_id = '00000000-0000-0000-0000-00000000aa02'), 1,
  'no answer neither counts a miss nor clears one');

select is(
  public.ingest_workday_pages_checked('[{"job_id": "00000000-0000-0000-0000-00000000aa02", "found": false}]', 60),
  1, 'a second miss in a row closes the posting');
select ok(not (select is_active from public.jobs where id = '00000000-0000-0000-0000-00000000aa02'), 'the closed posting leaves the feed');
do $$ begin perform public.ingest_workday_pages_due(0, 1440); end $$;
select is((select count(*)::int from public.ingest_workday_pages where job_id = '00000000-0000-0000-0000-00000000aa02'), 0,
  'the next claim drops a closed posting''s check state, so a reopened one starts over');

select is(
  public.ingest_workday_pages_checked('[{"job_id": "00000000-0000-0000-0000-00000000aa01", "found": false}]', 60)
  + public.ingest_workday_pages_checked('[{"job_id": "00000000-0000-0000-0000-00000000aa01", "found": true}]', 60)
  + public.ingest_workday_pages_checked('[{"job_id": "00000000-0000-0000-0000-00000000aa01", "found": false}]', 60),
  0, 'a found page clears the miss before it, so misses must be in a row');

-- Only Workday-lane postings are closed this way.
insert into public.ingest_workday_pages (job_id, due_at, misses) values ('00000000-0000-0000-0000-00000000aa05', now(), 1);
select is(
  public.ingest_workday_pages_checked('[{"job_id": "00000000-0000-0000-0000-00000000aa05", "found": false}]', 60),
  0, 'a posting from another source is never closed by a page check');

select ok(not has_table_privilege('authenticated', 'public.ingest_workday_pages', 'select'),
  'signed-in users cannot read the page-check state');
select ok(not has_function_privilege('anon', 'public.ingest_workday_pages_checked(jsonb, integer)', 'execute'),
  'visitors cannot record page checks');

select * from finish();
rollback;
