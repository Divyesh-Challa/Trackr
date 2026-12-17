-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-0000000000e1', 'e1@test.local', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000000e2', 'e2@test.local', now() - interval '2 days');
insert into public.signup_sources (user_id, source) values
  ('00000000-0000-0000-0000-0000000000e1', 'pgtap-funnel'), ('00000000-0000-0000-0000-0000000000e2', 'pgtap-funnel');

-- Widened name check
select lives_ok($$ insert into public.events (user_id, name, props) values ('00000000-0000-0000-0000-0000000000e1', 'onboarding_step', '{"step":"resume","variant":"a"}') $$, 'service role writes a new name');
select throws_ok($$ insert into public.events (user_id, name) values ('00000000-0000-0000-0000-0000000000e1', 'not_an_event') $$, '23514', null, 'unknown names are still rejected');

-- e1 walks the whole funnel; e2 only gets as far as pricing.
insert into public.events (user_id, name, created_at) values
  ('00000000-0000-0000-0000-0000000000e1', 'onboarding_done', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'first_save', now() - interval '2 days' + interval '3 hours'),
  ('00000000-0000-0000-0000-0000000000e1', 'pricing_view', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'checkout_start', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'trial_started', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'trial_converted', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'subscription_canceled', now()),
  ('00000000-0000-0000-0000-0000000000e2', 'first_save', now() - interval '2 days' + interval '30 hours'),
  ('00000000-0000-0000-0000-0000000000e2', 'pricing_view', now());
insert into public.user_activity values
  ('00000000-0000-0000-0000-0000000000e1', ((now() - interval '2 days') at time zone 'America/Toronto')::date + 1);
insert into public.subscriptions (user_id, status) values ('00000000-0000-0000-0000-0000000000e1', 'active');
insert into public.ai_usage (user_id, feature, model, cost_usd) values
  ('00000000-0000-0000-0000-0000000000e1', 'tailor', 'gemini', 0.40),
  ('00000000-0000-0000-0000-0000000000e1', 'cover_letter', 'gemini', 0.20),
  ('00000000-0000-0000-0000-0000000000e2', 'tailor', 'gemini', 5.00);

create temp table f as select * from public.revenue_funnel() where source = 'pgtap-funnel';
select is((select sum(signups)::int from f), 2, 'sign-ups per source');
select is((select sum(onboarded)::int from f), 1, 'onboarded');
select is((select sum(saved_24h)::int from f), 1, 'only a save within 24 hours counts');
select is((select sum(active_day1)::int from f), 1, 'active on day 1');
select is((select sum(viewed_pricing)::int from f), 2, 'viewed pricing');
select is((select sum(started_checkout)::int from f), 1, 'started checkout');
select is((select sum(started_trial)::int from f), 1, 'started a trial');
select is((select sum(paid_after_trial)::int from f), 1, 'paid after the trial');
select is((select sum(canceled)::int from f), 1, 'canceled');
select is((select sum(ai_cost_per_pro_usd) from f), 0.6000, 'AI cost per Pro user counts only Pro users');

-- RLS and grants
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e2","role":"authenticated"}', true);
select throws_ok($$ insert into public.events (user_id, name) values ('00000000-0000-0000-0000-0000000000e2', 'trial_converted') $$, '42501', null, 'users cannot forge billing events');
select throws_ok($$ select * from public.revenue_funnel() $$, '42501', null, 'users cannot read the funnel');
reset role;

select * from finish();
rollback;
