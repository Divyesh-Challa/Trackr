-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'sv1@test.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'sv2@test.local');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

select lives_ok($$ insert into public.survey_responses (user_id, disappointment, main_benefit, improvement, who_benefits)
  values ('00000000-0000-0000-0000-0000000000b1', 'very', 'Alerts', 'Faster tailoring', 'Co-op students') $$, 'user answers the survey');
select throws_ok($$ insert into public.survey_responses (user_id, disappointment) values ('00000000-0000-0000-0000-0000000000b1', 'very') $$,
  '23505', null, 'a second response for the same account is refused');
select throws_ok($$ insert into public.survey_responses (user_id, disappointment) values ('00000000-0000-0000-0000-0000000000b2', 'very') $$,
  '42501', null, 'cannot answer for someone else');
select is((select count(*)::int from public.survey_responses), 1, 'user reads their own response');
select throws_ok($$ update public.survey_responses set disappointment = 'not' $$, '42501', null, 'no update');
select throws_ok($$ delete from public.survey_responses $$, '42501', null, 'no delete');
select lives_ok($$ insert into public.events (user_id, name, props) values ('00000000-0000-0000-0000-0000000000b1', 'survey_answered', '{}') $$,
  'survey_answered can be logged');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select is((select count(*)::int from public.survey_responses), 0, 'other users cannot read it');
select throws_ok($$ insert into public.survey_responses (user_id, disappointment) values ('00000000-0000-0000-0000-0000000000b2', 'maybe') $$,
  '23514', null, 'unknown disappointment values are rejected');

reset role;
delete from auth.users where id = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.survey_responses), 0, 'deleting a user cascades their response');

select * from finish();
rollback;
