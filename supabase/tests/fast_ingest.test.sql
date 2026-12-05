-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

delete from public.jobs where job_url_canonical in ('fast:1', 'fast:2');

-- Found on the board first, then a list carries it an hour later.
select public.ingest_upsert_jobs('[{"source":"greenhouse","source_id":"f1","company_name":"Acme","title":"SWE Intern",
  "job_url":"https://x/f1","job_url_canonical":"fast:1","list_seen":false}]'::jsonb);
select is((select list_seen_at from public.jobs where job_url_canonical = 'fast:1'), null,
  'a board-only posting has no list stamp');
select public.ingest_upsert_jobs('[{"source":"greenhouse","source_id":"f1","company_name":"Acme","title":"SWE Intern",
  "job_url":"https://x/f1","job_url_canonical":"fast:1","list_seen":true}]'::jsonb);
select isnt((select list_seen_at from public.jobs where job_url_canonical = 'fast:1'), null,
  'the first list sighting is stamped');
update public.jobs set list_seen_at = '2026-01-01' where job_url_canonical = 'fast:1';
select public.ingest_upsert_jobs('[{"source":"greenhouse","source_id":"f1","company_name":"Acme","title":"SWE Intern",
  "job_url":"https://x/f1","job_url_canonical":"fast:1","list_seen":true}]'::jsonb);
select is((select list_seen_at from public.jobs where job_url_canonical = 'fast:1'), '2026-01-01'::timestamptz,
  'later list sightings keep the first stamp');

-- Inserted straight from a list: stamped at once.
select public.ingest_upsert_jobs('[{"source":"simplify","source_id":"f2","company_name":"Beta","title":"Data Intern",
  "job_url":"https://x/f2","job_url_canonical":"fast:2","list_seen":true}]'::jsonb);
select isnt((select list_seen_at from public.jobs where job_url_canonical = 'fast:2'), null,
  'a list-first posting is stamped on insert');

select ok('fast:1' in (select key from public.ingest_known_postings()), 'known postings include stored ones');
select is((select title from public.ingest_known_postings() where key = 'fast:2'), 'Data Intern',
  'known postings carry the role identity used to skip reposts');

set local role anon;
select throws_ok($$ select public.ingest_known_postings() $$, '42501', null, 'anon cannot list known postings');

select * from finish();
rollback;
