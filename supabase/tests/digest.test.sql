-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000d1', 'd1@test.local', now()),
  ('00000000-0000-0000-0000-0000000000d2', 'd2@test.local', now()),
  ('00000000-0000-0000-0000-0000000000d3', 'd3@test.local', null),
  ('00000000-0000-0000-0000-0000000000d4', 'd4@test.local', now()),
  ('00000000-0000-0000-0000-0000000000d5', 'd5@test.local', now());
update public.profiles set target_roles = '{software}', target_provinces = '{ON}' where id = '00000000-0000-0000-0000-0000000000d1';
-- Setup saves fields and terms as a feed-defaults query string, with the comma escaped.
update public.profiles set feed_defaults = 'discipline=software&term=S2027%2CF2027' where id = '00000000-0000-0000-0000-0000000000d4';
update public.profiles set feed_defaults = 'term=W2028' where id = '00000000-0000-0000-0000-0000000000d5';
update public.profiles set digest_opt_in = false where id = '00000000-0000-0000-0000-0000000000d2';

-- Keep only this test's postings in play.
update public.jobs set is_active = false;
insert into public.jobs (source, company_name, title, job_url, job_url_canonical, city, province, work_model, first_seen_at) values
  ('greenhouse', 'Acme', 'Software Intern', 'https://x.test/1', 'x.test/1', 'Toronto', 'ON', 'onsite', now() - interval '1 hour'),
  ('greenhouse', 'Acme', 'Software Co-op', 'https://x.test/2', 'x.test/2', 'Vancouver', 'BC', 'onsite', now() - interval '1 hour'),
  ('greenhouse', 'Acme', 'Software Dev Remote', 'https://x.test/3', 'x.test/3', null, null, 'remote', now() - interval '2 hours'),
  ('greenhouse', 'Acme', 'Marketing Intern', 'https://x.test/4', 'x.test/4', 'Toronto', 'ON', 'onsite', now() - interval '1 hour'),
  ('greenhouse', 'Acme', 'Software Old', 'https://x.test/5', 'x.test/5', 'Toronto', 'ON', 'onsite', now() - interval '5 days'),
  ('greenhouse', 'Acme', 'Software Hidden', 'https://x.test/6', 'x.test/6', 'Toronto', 'ON', 'onsite', now() - interval '1 hour');
insert into public.jobs (source, company_name, title, job_url, job_url_canonical, city, province, work_model, first_seen_at, disciplines, terms) values
  ('greenhouse', 'Acme', 'Platform Intern', 'https://x.test/7', 'x.test/7', 'Vancouver', 'BC', 'onsite', now() - interval '1 hour', '{software}', '{S2027}'),
  ('greenhouse', 'Acme', 'Analytics Intern', 'https://x.test/8', 'x.test/8', 'Vancouver', 'BC', 'onsite', now() - interval '1 hour', '{data}', '{S2027}'),
  ('greenhouse', 'Acme', 'Platform Co-op', 'https://x.test/9', 'x.test/9', 'Vancouver', 'BC', 'onsite', now() - interval '1 hour', '{software}', '{W2028}'),
  ('greenhouse', 'Acme', 'Untagged Intern', 'https://x.test/10', 'x.test/10', 'Vancouver', 'BC', 'onsite', now() - interval '1 hour', '{}', '{}');
insert into public.job_hides (user_id, job_id)
  select '00000000-0000-0000-0000-0000000000d1', id from public.jobs where job_url_canonical = 'x.test/6';

select is(
  (select digest_opt_in from public.profiles where id = '00000000-0000-0000-0000-0000000000d1'), true, 'the digest is on by default');

create temp table b as select * from public.digest_batch() where user_id::text like '00000000-0000-0000-0000-0000000000d%';
select is((select array_agg(x->>'title' order by x->>'title') from b, jsonb_array_elements(b.jobs) x where b.user_id = '00000000-0000-0000-0000-0000000000d1'),
  array['Software Dev Remote', 'Software Intern'], 'matches role and province (remote counts), skips old and hidden postings');
select is((select array_agg(x->>'title' order by x->>'title') from b, jsonb_array_elements(b.jobs) x where b.user_id = '00000000-0000-0000-0000-0000000000d4'),
  array['Platform Intern'], 'follows the saved fields and terms: other fields, other terms and untagged postings are left out');
select is((select array_agg(x->>'title' order by x->>'title') from b, jsonb_array_elements(b.jobs) x where b.user_id = '00000000-0000-0000-0000-0000000000d5'),
  array['Platform Co-op'], 'a terms-only pick follows the term across fields');
select is((select count(*)::int from b where user_id = '00000000-0000-0000-0000-0000000000d2'), 0, 'opted-out users get nothing');
select is((select count(*)::int from b where user_id = '00000000-0000-0000-0000-0000000000d3'), 0, 'unconfirmed emails get nothing');
select is((select email from b where user_id = '00000000-0000-0000-0000-0000000000d1'), 'd1@test.local', 'the email address is returned');
select is((select count(*)::int from public.digest_batch() where user_id = '00000000-0000-0000-0000-0000000000d1'), 0,
  'a digest is claimed once a day');

select public.digest_unsubscribe('00000000-0000-0000-0000-0000000000d1');
select is((select digest_opt_in from public.profiles where id = '00000000-0000-0000-0000-0000000000d1'), false, 'unsubscribe turns it off');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
select throws_ok($$ select * from public.digest_batch() $$, '42501', null, 'users cannot run the digest');
select throws_ok($$ select public.digest_unsubscribe('00000000-0000-0000-0000-0000000000d2') $$, '42501', null,
  'users cannot unsubscribe someone else');

select * from finish();
rollback;
