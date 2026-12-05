-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'd1@test.local'),
  ('00000000-0000-0000-0000-0000000000d2', 'd2@test.local'),
  ('00000000-0000-0000-0000-0000000000d3', 'd3@test.local');

-- d1 subscribes from their browser.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://push.example/d1', 'k1', 'a1');
select is((select count(*)::int from public.push_subscriptions), 1, 'owner can subscribe');
select throws_ok($$ insert into public.push_subscriptions (endpoint, p256dh, auth) values ('http://x', 'k', 'a') $$,
  '23514', null, 'only https push endpoints are stored');
select throws_ok($$ select * from public.ingest_claim_alerts() $$, '42501', null, 'users cannot claim alerts');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
select is((select count(*)::int from public.push_subscriptions), 0, 'subscriptions are private');
insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://push.example/d2', 'k2', 'a2');
reset role;

-- d3 subscribes too. d1 and d3 are Pro, d2 is free with no targets; d3 targets BC only.
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('00000000-0000-0000-0000-0000000000d3', 'https://push.example/d3', 'k3', 'a3');
insert into public.subscriptions (user_id, status) values
  ('00000000-0000-0000-0000-0000000000d1', 'active'),
  ('00000000-0000-0000-0000-0000000000d3', 'trialing');
update public.profiles set target_roles = '{software}', target_provinces = '{ON}'
  where id = '00000000-0000-0000-0000-0000000000d1';
update public.profiles set target_provinces = '{BC}' where id = '00000000-0000-0000-0000-0000000000d3';

update public.jobs set alerted_at = now() where alerted_at is null;
insert into public.jobs (source, company_name, title, job_url, job_url_canonical, city, province, first_seen_at)
values ('greenhouse', 'Acme', 'Software Engineer Intern', 'https://x/p1', 'push:1', 'Toronto', 'ON', now()),
       ('greenhouse', 'Acme', 'Data Analyst Intern', 'https://x/p2', 'push:2', 'Toronto', 'ON', now()),
       ('greenhouse', 'Old', 'Software Intern', 'https://x/p3', 'push:3', 'Toronto', 'ON', now() - interval '2 hours');

select results_eq(
  $$ select endpoint, title from public.ingest_claim_alerts() order by 1, 2 $$,
  $$ values ('https://push.example/d1', 'Software Engineer Intern'), ('https://push.example/d2', 'Data Analyst Intern'),
            ('https://push.example/d2', 'Software Engineer Intern') $$,
  'subscribers get postings matching their roles and provinces, free ones included');
select is((select count(*)::int from public.ingest_claim_alerts()), 0, 'each posting alerts once');
select is((select alerted_at from public.jobs where job_url_canonical = 'push:3'), null,
  'postings older than an hour are never alerted');

-- A remote posting reaches d3 despite the BC filter.
insert into public.jobs (source, company_name, title, job_url, job_url_canonical, work_model, first_seen_at)
values ('lever', 'Beta', 'Software Intern', 'https://x/p4', 'push:4', 'remote', now());
select results_eq(
  $$ select endpoint, place from public.ingest_claim_alerts() order by 1 $$,
  $$ values ('https://push.example/d1', 'Remote'), ('https://push.example/d2', 'Remote'), ('https://push.example/d3', 'Remote') $$,
  'remote postings match any province');

-- d2 has had 3 today: the free cap. Pro d1 keeps getting them.
insert into public.jobs (source, company_name, title, job_url, job_url_canonical, city, province, first_seen_at)
values ('greenhouse', 'Gamma', 'Software Developer Intern', 'https://x/p5', 'push:5', 'Toronto', 'ON', now());
select results_eq(
  $$ select endpoint from public.ingest_claim_alerts() order by 1 $$,
  $$ values ('https://push.example/d1') $$,
  'free accounts get 3 alerts a day, Pro gets every one');
select is((select count(*)::int from public.alert_sends where user_id = '00000000-0000-0000-0000-0000000000d2'), 3,
  'free sends are logged');
select is((select count(*)::int from public.alert_sends where user_id = '00000000-0000-0000-0000-0000000000d1'), 0,
  'Pro sends are not logged');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
select is((select count(*)::int from public.alert_sends), 3, 'owners read their own sends');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
select is((select count(*)::int from public.alert_sends), 0, 'sends are private');
reset role;

select public.ingest_drop_push('https://push.example/d3');
select is((select count(*)::int from public.push_subscriptions where endpoint = 'https://push.example/d3'), 0,
  'dead subscriptions are dropped');

set local role anon;
select throws_ok($$ select * from public.push_subscriptions $$, '42501', null, 'anon cannot read subscriptions');

select * from finish();
rollback;
