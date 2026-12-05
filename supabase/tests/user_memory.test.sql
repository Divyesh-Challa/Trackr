-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'e1@test.local'),
  ('00000000-0000-0000-0000-0000000000e2', 'e2@test.local');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);

insert into public.user_memory (fact) values ('Prefers backend roles');
select is((select source from public.user_memory), 'user', 'owner can add a memory; source defaults to user');
select throws_ok($$ insert into public.user_memory (fact, source) values ('x', 'user') $$, '23514', null, 'empty-ish facts are rejected');
select throws_ok($$ insert into public.user_memory (fact, source) values ('Fine fact', 'admin') $$, '23514', null, 'source is user or assistant');
select throws_ok($$ insert into public.user_memory (user_id, fact) values ('00000000-0000-0000-0000-0000000000e2', 'Planted') $$,
  '42501', null, 'cannot add memories for someone else');
update public.user_memory set fact = 'Prefers backend and infra roles';
select is((select fact from public.user_memory), 'Prefers backend and infra roles', 'owner can edit a fact');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e2","role":"authenticated"}', true);
select is((select count(*)::int from public.user_memory), 0, 'memories are private');
update public.user_memory set fact = 'Hijacked';
delete from public.user_memory;
insert into public.user_memory (fact) select 'Fact ' || g from generate_series(1, 100) g;
select throws_ok($$ insert into public.user_memory (fact) values ('One too many') $$, '23514', null, 'at most 100 memories per user');

reset role;
select is((select fact from public.user_memory where user_id = '00000000-0000-0000-0000-0000000000e1'),
  'Prefers backend and infra roles', 'the other user could not edit or delete it');

select * from finish();
rollback;
