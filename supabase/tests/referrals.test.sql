-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email, email_confirmed_at, created_at) values
  ('00000000-0000-0000-0000-0000000000e1', 'e1@test.local', now(), now() - interval '30 days'),
  ('00000000-0000-0000-0000-0000000000e2', 'e2@test.local', now(), now()),
  ('00000000-0000-0000-0000-0000000000e3', 'e3@test.local', now(), now() - interval '3 days');

-- e1 shares a code.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);
select matches((select code from public.my_referral()), '^[a-z0-9]{8}$', 'a code is created on first use');
create temp table c as select code from public.my_referral();
grant select on c to authenticated;
select is((select code from public.my_referral()), (select code from c), 'the code is stable');
select ok(not public.claim_referral((select code from c)), 'nobody can refer themselves');
select throws_ok($$ update public.referral_accounts set bonus_until = now() + interval '1 year' $$,
  '42501', null, 'users cannot grant themselves a bonus');

-- e3's account is 3 days old: too late to be referred.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e3","role":"authenticated"}', true);
select ok(not public.claim_referral((select code from c)), 'only new accounts can be referred');

-- e2 signs up through the link.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e2","role":"authenticated"}', true);
select ok(public.claim_referral((select code from c)), 'a new account is referred');
select ok(not public.claim_referral((select code from c)), 'a referral is recorded once');
select is((select count(*)::int from public.referrals), 0, 'referees cannot read the referral row');
reset role;
select is(public.is_pro('00000000-0000-0000-0000-0000000000e2'), false, 'no reward before onboarding and a tracked job');

-- e2 finishes onboarding and tracks a job: both get a month.
insert into public.application_profiles (user_id, onboarded_at) values ('00000000-0000-0000-0000-0000000000e2', now())
  on conflict (user_id) do update set onboarded_at = now();
select is(public.is_pro('00000000-0000-0000-0000-0000000000e2'), false, 'onboarding alone is not enough');
insert into public.applications (user_id, company_name, role_title)
  values ('00000000-0000-0000-0000-0000000000e2', 'Acme', 'SWE Intern');
select ok(public.is_pro('00000000-0000-0000-0000-0000000000e2') and public.is_pro('00000000-0000-0000-0000-0000000000e1'),
  'both get Pro once the friend tracks a job');

-- The referrer's bonus stops growing after 6 rewarded referrals.
update public.referral_accounts set bonus_until = now() where user_id = '00000000-0000-0000-0000-0000000000e1';
insert into auth.users (id, email, email_confirmed_at)
  select ('00000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, i || '@cap.local', now()
  from generate_series(1, 6) i;
insert into public.referrals (referee_id, referrer_id)
  select ('00000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000000e1'
  from generate_series(1, 6) i;
insert into public.application_profiles (user_id, onboarded_at)
  select ('00000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, now() from generate_series(1, 6) i
  on conflict (user_id) do update set onboarded_at = now();
insert into public.applications (user_id, company_name, role_title)
  select ('00000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, 'Acme', 'Intern' from generate_series(1, 6) i;
select is((select count(*)::int from public.referrals where referrer_id = '00000000-0000-0000-0000-0000000000e1' and rewarded_at is not null),
  7, 'all seven friends were rewarded');
select ok((select bonus_until from public.referral_accounts where user_id = '00000000-0000-0000-0000-0000000000e1')
  between now() + interval '4 months' and now() + interval '5 months 2 days',
  'the referrer earned 5 more months (6 in total), not 6 more');

select * from finish();
rollback;
