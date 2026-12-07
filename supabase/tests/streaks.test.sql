-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@test.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'a2@test.local');

select throws_ok($$ update public.profiles set handle = 'No Spaces!' where id = '00000000-0000-0000-0000-0000000000a1' $$,
  '23514', null, 'handles are lowercase letters, digits and underscores');
update public.profiles set handle = 'ada', leaderboard_opt_in = true where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set handle = 'bob' where id = '00000000-0000-0000-0000-0000000000a2';
select throws_ok($$ update public.profiles set handle = 'ada' where id = '00000000-0000-0000-0000-0000000000a2' $$,
  '23505', null, 'handles are unique');

-- a1: active today, yesterday and three days ago (two runs: 2 days and 1 day).
insert into public.applications (user_id, company_name, role_title, created_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'A', 'Intern', now()),
  ('00000000-0000-0000-0000-0000000000a1', 'B', 'Intern', now() - interval '1 day'),
  ('00000000-0000-0000-0000-0000000000a1', 'C', 'Intern', now() - interval '3 days');
insert into public.practice_answers (user_id, question_id, answer)
  select '00000000-0000-0000-0000-0000000000a1', min(id), repeat('x', 60) from public.practice_questions;
insert into public.practice_answers (user_id, question_id, answer)
  select '00000000-0000-0000-0000-0000000000a1', min(id), repeat('y', 60) from public.practice_questions;
update public.applications set applied_at = (now() at time zone 'America/Toronto')::date where company_name = 'A';
-- a2 is active but hasn't opted in.
insert into public.applications (user_id, company_name, role_title, applied_at) values
  ('00000000-0000-0000-0000-0000000000a2', 'D', 'Intern', (now() at time zone 'America/Toronto')::date);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select results_eq('select current_days, best_days, active_today from public.my_streak()',
  $$ values (2, 2, true) $$, 'streak counts consecutive active days ending today');
select is((select answers from public.leaderboard_week() where handle = 'ada'), 1, 'one question counts once a day');
select is((select applied from public.leaderboard_week() where handle = 'ada'), 1, 'applications this week count');
select is((select count(*)::int from public.leaderboard_week() where handle = 'bob'), 0, 'people who did not opt in are hidden');
select ok((select is_me from public.leaderboard_week() where handle = 'ada'), 'the board marks your own row');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select results_eq('select current_days, best_days, active_today from public.my_streak()',
  $$ values (1, 1, true) $$, 'each user sees only their own streak');

set local role anon;
select throws_ok('select * from public.leaderboard_week()', '42501', null, 'signed-out visitors cannot read the board');

select * from finish();
rollback;
