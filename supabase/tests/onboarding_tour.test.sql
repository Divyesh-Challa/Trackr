-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'f1@test.local'),
  ('00000000-0000-0000-0000-0000000000f2', 'f2@test.local');
insert into public.signup_sources (user_id, source) values ('00000000-0000-0000-0000-0000000000f1', 'tiktok');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);

select is((select toured_at from public.profiles), null, 'toured_at starts empty');
update public.profiles set toured_at = now();
select isnt((select toured_at from public.profiles), null, 'owner can stamp toured_at');

select public.set_heard_from('friend');
select is((select heard_from || '/' || source from public.signup_sources), 'friend/tiktok', 'heard_from saves without clobbering the UTM source');
select throws_ok($$ select public.set_heard_from('billboard') $$, '23514', null, 'values off the list are rejected');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated"}', true);
select is((select count(*)::int from public.signup_sources), 0, 'the other user cannot read it');
update public.profiles set toured_at = now() where id = '00000000-0000-0000-0000-0000000000f1';
select public.set_heard_from('search');

reset role;
select is((select toured_at is not null from public.profiles where id = '00000000-0000-0000-0000-0000000000f1'), true, 'the other user did not change it');
select is((select heard_from from public.signup_sources where user_id = '00000000-0000-0000-0000-0000000000f1'), 'friend', 'each user writes only their own row');

select * from finish();
rollback;
