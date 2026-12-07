-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

select is(public.company_slug('Acme, Inc.'), 'acme-inc', 'punctuation folds to dashes');
select is(public.company_slug('ACME inc'), 'acme-inc', 'case folds, so name variants share a page');
select is(public.company_slug('!!!'), null, 'names with no letters get no page');

insert into public.jobs (source, company_name, title, job_url, job_url_canonical, is_active, first_seen_at, last_seen_at) values
  ('greenhouse', 'Slugtest Co', 'Intern A', 'https://x.test/a', 'https://x.test/a', true, now() - interval '2 days', now()),
  ('greenhouse', 'SlugTest Co', 'Intern B', 'https://x.test/b', 'https://x.test/b', false, now() - interval '40 days', now() - interval '10 days');

set local role anon;
select is((select open_count from public.company_profile('slugtest-co')), 1, 'anon reads a profile; open roles counted');
select is((select total_count from public.company_profile('slugtest-co')), 2, 'closed postings count toward history');
select is((select median_days_open from public.company_profile('slugtest-co')), 30, 'days open comes from closed postings');
select is((select count(*)::int from public.company_profile('no-such-company')), 0, 'unknown slugs return nothing');
select ok(exists (select 1 from public.hiring_now(50) where slug = 'slugtest-co' and new_week = 1), 'hiring now counts this week''s open roles');

select * from finish();
rollback;
