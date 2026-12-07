-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into public.jobs (source, source_id, company_name, title, job_url, job_url_canonical, city, disciplines, terms, job_type, salary_min, salary_max, salary_period, salary_source, first_seen_at, last_seen_at)
values
  ('greenhouse', 'r1', 'Report Co', 'Data Intern', 'https://example.com/r1', 'https://example.com/r1', 'Toronto', '{data_ml}', '{S2027}', 'internship', 24, 28, 'hour', 'posted', '2026-10-10 15:00-04', now()),
  ('greenhouse', 'r2', 'Report Co', 'SWE Intern', 'https://example.com/r2', 'https://example.com/r2', 'Toronto', '{software}', '{S2027}', 'internship', null, null, null, null, '2026-10-12 15:00-04', now()),
  ('lever', 'r3', 'Other Co', 'SWE Co-op', 'https://example.com/r3', 'https://example.com/r3', 'Ottawa', '{software}', '{W2027}', 'coop', 30, null, 'hour', 'posted', '2026-10-20 15:00-04', now()),
  ('lever', 'r4', 'Other Co', 'Next month', 'https://example.com/r4', 'https://example.com/r4', 'Ottawa', '{software}', '{W2027}', 'coop', null, null, null, null, '2026-11-02 15:00-05', now());

select public.build_monthly_report('2026-10-15');
select is((select figures->>'total' from public.monthly_reports where month = '2026-10-01'), '3', 'counts postings first seen in the month');
select is((select figures->'by_discipline'->0->>'key' from public.monthly_reports where month = '2026-10-01'), 'software', 'disciplines are ranked');
select is((select (figures->>'median_hourly')::int from public.monthly_reports where month = '2026-10-01'), 28, 'median hourly pay uses stated hourly pay only');

update public.jobs set title = 'Changed' where source_id = 'r1';
insert into public.jobs (source, source_id, company_name, title, job_url, job_url_canonical, first_seen_at, last_seen_at)
  values ('lever', 'r5', 'Late Co', 'Late', 'https://example.com/r5', 'https://example.com/r5', '2026-10-30 12:00-04', now());
select public.build_monthly_report('2026-10-01');
select is((select figures->>'total' from public.monthly_reports where month = '2026-10-01'), '3', 'a built month is frozen');

select public.build_monthly_report((now() at time zone 'America/Toronto')::date);
select is((select count(*)::int from public.monthly_reports where month = date_trunc('month', now() at time zone 'America/Toronto')::date), 0,
  'the current month is not built until it ends');

set local role anon;
select ok((select count(*) from public.monthly_reports) >= 1, 'anyone can read reports');
select throws_ok($$ select public.build_monthly_report('2026-09-01') $$, '42501', null, 'only the scheduler can build reports');

select * from finish();
rollback;
