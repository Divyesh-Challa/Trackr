-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ev1@test.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'ev2@test.local');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select lives_ok($$ insert into public.events (user_id, name, props) values ('00000000-0000-0000-0000-0000000000a1', 'apply_click', '{"job_id":"x"}') $$, 'user logs their own event');
select throws_ok($$ insert into public.events (user_id, name) values ('00000000-0000-0000-0000-0000000000a2', 'apply_click') $$, '42501', null, 'cannot log for someone else');
select throws_ok($$ insert into public.events (user_id, name) values (null, 'apply_click') $$, '42501', null, 'cannot insert an anonymous row');
select is((select count(*)::int from public.events), 1, 'user reads their own events');
select throws_ok($$ update public.events set name = 'watch_set' $$, '42501', null, 'no update');
select throws_ok($$ delete from public.events $$, '42501', null, 'no delete');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select is((select count(*)::int from public.events), 0, 'other users cannot read them');
select throws_ok($$ insert into public.events (user_id, name, props) values ('00000000-0000-0000-0000-0000000000a2', 'apply_click', ('{"x":"' || repeat('a', 3000) || '"}')::jsonb) $$, '23514', null, 'oversized props are rejected');

reset role;
select throws_ok($$ insert into public.events (user_id, name) values ('00000000-0000-0000-0000-0000000000a1', 'unknown_event') $$, '23514', null, 'unknown names are rejected');
delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from public.events), 0, 'deleting a user cascades their events');

select * from finish();
rollback;
