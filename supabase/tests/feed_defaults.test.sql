-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'f1@test.local'),
  ('00000000-0000-0000-0000-0000000000f2', 'f2@test.local');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);

update public.profiles set feed_defaults = 'province=ON&term=S2027' where id = '00000000-0000-0000-0000-0000000000f1';
select is((select feed_defaults from public.profiles where id = '00000000-0000-0000-0000-0000000000f1'),
  'province=ON&term=S2027', 'owner can save a default feed');
select throws_ok($$ update public.profiles set feed_defaults = '<script>' where id = '00000000-0000-0000-0000-0000000000f1' $$,
  '23514', null, 'only query-string text is stored');
select throws_ok($$ update public.profiles set feed_defaults = repeat('a', 501) where id = '00000000-0000-0000-0000-0000000000f1' $$,
  '23514', null, 'defaults are capped at 500 characters');

update public.profiles set feed_defaults = 'province=BC' where id = '00000000-0000-0000-0000-0000000000f2';
reset role;
select is((select feed_defaults from public.profiles where id = '00000000-0000-0000-0000-0000000000f2'), null, 'cannot set someone else''s defaults');

select * from finish();
rollback;
