-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-0000000000f1', 'f1@test.local', now()),
  ('00000000-0000-0000-0000-0000000000f2', 'f2@test.local', now() - interval '3 days'),
  ('00000000-0000-0000-0000-0000000000f3', 'f3@test.local', now() - interval '20 days'),
  ('00000000-0000-0000-0000-0000000000f4', 'f4@test.local', now() - interval '20 days');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);
select public.record_signup_source('pgtap-src', 'social', 'launch', 'www.reddit.com', '/');
select public.record_signup_source('discord', null, null, null, '/');
select is((select source from public.signup_sources), 'pgtap-src', 'the first source sticks');
select public.touch_activity();
select public.touch_activity();
select is((select count(*)::int from public.user_activity), 1, 'one activity row per day');
select throws_ok($$ insert into public.user_activity values ('00000000-0000-0000-0000-0000000000f1', '2020-01-01') $$,
  '42501', null, 'users cannot write activity directly');
select throws_ok($$ select * from public.launch_metrics() $$, '42501', null, 'users cannot read launch metrics');

-- f2's account is 3 days old: too late to record a source.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated"}', true);
select public.record_signup_source('twitter', null, null, null, '/');
select is((select count(*)::int from public.signup_sources), 0, 'old accounts cannot set a source; others are hidden');
select is((select count(*)::int from public.user_activity), 0, 'activity of other users is hidden');
reset role;

-- f3 came back in week 2, f4 did not.
insert into public.signup_sources (user_id, source) values
  ('00000000-0000-0000-0000-0000000000f3', 'pgtap-src'), ('00000000-0000-0000-0000-0000000000f4', 'pgtap-src');
insert into public.user_activity values
  ('00000000-0000-0000-0000-0000000000f3', ((now() - interval '20 days') at time zone 'America/Toronto')::date + 9),
  ('00000000-0000-0000-0000-0000000000f4', ((now() - interval '20 days') at time zone 'America/Toronto')::date + 2);
create temp table m as select * from public.launch_metrics();
select is((select sum(signups)::int from m where source = 'pgtap-src'), 3, 'tagged sign-ups are counted');
select is((select sum(eligible)::int from m where source = 'pgtap-src'), 2, 'only accounts 14+ days old are eligible');
select is((select sum(retained_w2)::int from m where source = 'pgtap-src'), 1, 'only activity on days 7-13 counts as retained');
select ok((select sum(signups) from m where source = 'direct') >= 1, 'sign-ups without a source count as direct');

select * from finish();
rollback;
