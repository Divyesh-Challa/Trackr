-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

-- Push every existing posting out of the 14-day window so only this test's rows count.
update public.jobs set first_seen_at = now() - interval '30 days';

select public.ingest_upsert_jobs(jsonb_build_array(
  jsonb_build_object('source','greenhouse','source_id','s0','company_name','Speedco','title','Old role','job_url','https://x/s0','job_url_canonical','speed:0'),
  jsonb_build_object('source','greenhouse','source_id','s1','company_name','Speedco','title','A','job_url','https://x/s1','job_url_canonical','speed:1'),
  jsonb_build_object('source','lever','source_id','s2','company_name','SPEEDCO','title','B','job_url','https://x/s2','job_url_canonical','speed:2'),
  jsonb_build_object('source','ashby','source_id','s3','company_name','Speedco','title','C','job_url','https://x/s3','job_url_canonical','speed:3'),
  jsonb_build_object('source','greenhouse','source_id','s4','company_name','Newco','title','Backfill','job_url','https://x/s4','job_url_canonical','speed:4'),
  jsonb_build_object('source','greenhouse','source_id','s5','company_name','Speedco','title','Date only','job_url','https://x/s5','job_url_canonical','speed:5'),
  jsonb_build_object('source','simplify','source_id','s6','company_name','Speedco','title','From a list','job_url','https://x/s6','job_url_canonical','speed:6')
));

-- Speedco has been watched for 20 days; these went live since and were seen 10, 30 and 50 min later.
update public.jobs set first_seen_at = now() - interval '20 days' where job_url_canonical = 'speed:0';
update public.jobs set posted_at = '2026-12-01 14:17:00Z', first_seen_at = now() where job_url_canonical in ('speed:1','speed:2','speed:3','speed:5','speed:6');
update public.jobs set posted_at = now() - interval '10 minutes' where job_url_canonical = 'speed:1';
update public.jobs set posted_at = now() - interval '30 minutes' where job_url_canonical in ('speed:2', 'speed:6');
update public.jobs set posted_at = now() - interval '50 minutes' where job_url_canonical = 'speed:3';
-- Left out: a board seen for the first time (posted before we watched it) and a date-only timestamp.
update public.jobs set posted_at = now() - interval '5 days', first_seen_at = now() where job_url_canonical = 'speed:4';
update public.jobs set posted_at = date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' where job_url_canonical = 'speed:5';

select is((select speed_samples from public.feed_pulse()), 3, 'only measurable company-board postings count');
select is((select speed_median_min from public.feed_pulse()), 30, 'median minutes from live to seen');

set local role anon;
select lives_ok($$ select * from public.feed_pulse() $$, 'anon can read the pulse');

select * from finish();
rollback;
