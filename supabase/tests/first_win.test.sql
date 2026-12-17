-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000b1', 'b1@test.local');

select is((select rollout_percent from public.feature_flags where key = 'onboarding_first_win'), 50, 'onboarding_first_win is seeded at 50%');
select is((select enabled from public.feature_flags where key = 'onboarding_first_win'), true, 'and it is enabled');

select lives_ok($$ insert into public.events (user_id, name) values ('00000000-0000-0000-0000-0000000000b1', 'heard_prompt_dismissed') $$, 'dismissal is an allowed event');

insert into public.applications (user_id, company_name, role_title) values ('00000000-0000-0000-0000-0000000000b1', 'Acme', 'Intern');
select is((select count(*)::int from public.events where user_id = '00000000-0000-0000-0000-0000000000b1' and name = 'first_save'), 1, 'the first application logs first_save');

insert into public.applications (user_id, company_name, role_title) values ('00000000-0000-0000-0000-0000000000b1', 'Beta', 'Intern');
select is((select count(*)::int from public.events where user_id = '00000000-0000-0000-0000-0000000000b1' and name = 'first_save'), 1, 'later applications do not log it again');

-- A user who already has first_save (events) is not logged twice if their first application is deleted and re-added.
delete from public.applications where user_id = '00000000-0000-0000-0000-0000000000b1';
insert into public.applications (user_id, company_name, role_title) values ('00000000-0000-0000-0000-0000000000b1', 'Gamma', 'Intern');
select is((select count(*)::int from public.events where user_id = '00000000-0000-0000-0000-0000000000b1' and name = 'first_save'), 1, 'a re-added first application does not duplicate it');

select * from finish();
rollback;
