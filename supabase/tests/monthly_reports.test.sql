-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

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

-- One city per place, named as the /internships pages name it: the November 2026 report listed
-- Montreal 51 and Montréal 11 as two cities.
insert into public.jobs (source, source_id, company_name, title, job_url, job_url_canonical, city, job_type, first_seen_at, last_seen_at)
values
  ('greenhouse', 'c1', 'Report Co', 'Software Developer Intern', 'https://example.com/c1', 'https://example.com/c1', 'Montréal', 'internship', '2026-08-04 10:00-04', now()),
  ('lever', 'c2', 'Other Co', 'Data Analyst Co-op', 'https://example.com/c2', 'https://example.com/c2', 'Montréal', 'coop', '2026-08-11 10:00-04', now()),
  ('lever', 'c3', 'Other Co', 'QA Co-op', 'https://example.com/c3', 'https://example.com/c3', 'Montreal', 'coop', '2026-08-12 10:00-04', now()),
  ('greenhouse', 'c4', 'Report Co', 'SWE Intern', 'https://example.com/c4', 'https://example.com/c4', 'Toronto', 'internship', '2026-08-18 10:00-04', now()),
  ('greenhouse', 'c5', 'Report Co', 'ML Intern', 'https://example.com/c5', 'https://example.com/c5', 'Toronto', 'internship', '2026-08-19 10:00-04', now());
select public.build_monthly_report('2026-08-01');
select is((select figures->'by_city' from public.monthly_reports where month = '2026-08-01'),
  '[{"key": "Montreal", "count": 3}, {"key": "Toronto", "count": 2}]'::jsonb,
  'spellings of one city are counted together, under its plain spelling, before ranking');
select is(public.merge_city_spellings('[{"key": "Toronto", "count": 103}, {"key": "Montreal", "count": 51}, {"key": "Markham", "count": 42},
    {"key": "Vancouver", "count": 35}, {"key": "Ottawa", "count": 30}, {"key": "Calgary", "count": 20}, {"key": "Mississauga", "count": 14},
    {"key": "Montréal", "count": 11}, {"key": "Oakville", "count": 10}, {"key": "Burnaby", "count": 7}]'),
  '[{"key": "Toronto", "count": 103}, {"key": "Montreal", "count": 62}, {"key": "Markham", "count": 42}, {"key": "Vancouver", "count": 35},
    {"key": "Ottawa", "count": 30}, {"key": "Calgary", "count": 20}, {"key": "Mississauga", "count": 14}, {"key": "Oakville", "count": 10},
    {"key": "Burnaby", "count": 7}]'::jsonb,
  'a frozen city list is merged by summing its rows');

select public.build_monthly_report((now() at time zone 'America/Toronto')::date);
select is((select count(*)::int from public.monthly_reports where month = date_trunc('month', now() at time zone 'America/Toronto')::date), 0,
  'the current month is not built until it ends');

set local role anon;
select ok((select count(*) from public.monthly_reports) >= 1, 'anyone can read reports');
select throws_ok($$ select public.build_monthly_report('2026-09-01') $$, '42501', null, 'only the scheduler can build reports');

select * from finish();
rollback;
