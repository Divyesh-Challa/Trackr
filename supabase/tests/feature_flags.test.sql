-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'f1@test.local'),
  ('00000000-0000-0000-0000-0000000000f2', 'f2@test.local');
insert into public.feature_flags (key, enabled, rollout_percent) values ('beta', true, 50);
insert into public.feature_flag_overrides (key, user_id, enabled) values
  ('beta', '00000000-0000-0000-0000-0000000000f1', true),
  ('beta', '00000000-0000-0000-0000-0000000000f2', false);

select throws_ok($$ insert into public.feature_flags (key, rollout_percent) values ('bad', 101) $$, '23514', null, 'rollout_percent is 0..100');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);

select is((select count(*)::int from public.feature_flags where key = 'beta'), 1, 'signed-in users read flags');
select is((select count(*)::int from public.feature_flag_overrides), 1, 'user sees only own override');
select is((select user_id from public.feature_flag_overrides), '00000000-0000-0000-0000-0000000000f1'::uuid, 'and it is theirs');
select throws_ok($$ insert into public.feature_flags (key) values ('mine') $$, '42501', null, 'cannot create flags');
select throws_ok($$ update public.feature_flags set enabled = false $$, '42501', null, 'cannot update flags');
select throws_ok($$ insert into public.feature_flag_overrides (key, user_id, enabled) values ('beta', '00000000-0000-0000-0000-0000000000f1', true) $$, '42501', null, 'cannot write overrides');

set local role anon;
select throws_ok($$ select * from public.feature_flags $$, '42501', null, 'anon cannot read flags');

reset role;
delete from auth.users where id = '00000000-0000-0000-0000-0000000000f2';
select is((select count(*)::int from public.feature_flag_overrides), 1, 'deleting a user cascades their overrides');

select * from finish();
rollback;
