-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'f1@test.local'),
  ('00000000-0000-0000-0000-0000000000f2', 'f2@test.local');

select ok((select count(*) from public.practice_questions) >= 100, 'the question bank is seeded');
select is((select count(*)::int from public.practice_questions where category = 'role' and discipline is null), 0, 'field questions name a field');

set local role anon;
select ok((select count(*) from public.practice_questions) > 0, 'anyone can read the questions');
select throws_ok($$ insert into public.practice_questions (category, prompt) values ('behavioural', 'Planted?') $$, '42501', null, 'nobody can add questions');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);
insert into public.practice_answers (question_id, answer) values ((select min(id) from public.practice_questions), 'I led the club website rebuild.');
select is((select count(*)::int from public.practice_answers), 1, 'owner can save an answer');
select throws_ok($$ insert into public.practice_answers (user_id, question_id, answer)
  values ('00000000-0000-0000-0000-0000000000f2', (select min(id) from public.practice_questions), 'Planted') $$,
  '42501', null, 'cannot save answers for someone else');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated"}', true);
select is((select count(*)::int from public.practice_answers), 0, 'answers are private');
delete from public.practice_answers;

reset role;
select is((select count(*)::int from public.practice_answers where user_id = '00000000-0000-0000-0000-0000000000f1'), 1, 'the other user could not delete it');
insert into public.ai_usage (user_id, feature, model) values ('00000000-0000-0000-0000-0000000000f1', 'practice_feedback', 'test');
select pass('ai_usage accepts practice_feedback');

select * from finish();
rollback;
