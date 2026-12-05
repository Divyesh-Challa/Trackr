-- Referrals: share trackr/?ref=<code>. When the friend verifies their email, finishes onboarding and tracks a
-- job, both get a month of Pro (bonus_until). A referrer earns at most 6 months. Nothing here is writable by
-- users directly: codes and bonuses change only through the functions below.

create table public.referral_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null unique check (code ~ '^[a-z0-9]{8}$'),
  bonus_until timestamptz
);
alter table public.referral_accounts enable row level security;
create policy "referral_accounts: owner can read" on public.referral_accounts for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.referral_accounts from anon, authenticated;
grant select on public.referral_accounts to authenticated;

create table public.referrals (
  referee_id uuid primary key references auth.users (id) on delete cascade,
  referrer_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  check (referee_id <> referrer_id)
);
create index referrals_referrer_idx on public.referrals (referrer_id);
alter table public.referrals enable row level security;
create policy "referrals: referrer can read" on public.referrals for select to authenticated
  using (referrer_id = (select auth.uid()));
revoke all on public.referrals from anon, authenticated;
grant select on public.referrals to authenticated;

-- The user's code, created on first use.
create function public.ensure_referral_account(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  select code into v_code from public.referral_accounts where user_id = p_user;
  while v_code is null loop
    v_code := substr(md5(gen_random_uuid()::text), 1, 8);
    insert into public.referral_accounts (user_id, code) values (p_user, v_code)
      on conflict do nothing;
    select code into v_code from public.referral_accounts where user_id = p_user;
  end loop;
  return v_code;
end;
$$;

create function public.my_referral()
returns table (code text, bonus_until timestamptz, invited integer, rewarded integer)
language sql
security definer
set search_path = ''
as $$
  select public.ensure_referral_account(auth.uid()),
         (select a.bonus_until from public.referral_accounts a where a.user_id = auth.uid()),
         (select count(*)::integer from public.referrals r where r.referrer_id = auth.uid()),
         (select count(*)::integer from public.referrals r where r.referrer_id = auth.uid() and r.rewarded_at is not null);
$$;

-- Called once at sign-in with the code from the invite link. Only brand-new accounts can be referred.
create function public.claim_referral(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_referrer uuid;
  v_new integer;
begin
  select user_id into v_referrer from public.referral_accounts where code = lower(p_code);
  if v_user is null or v_referrer is null or v_referrer = v_user
     or not exists (select 1 from auth.users u where u.id = v_user and u.created_at > now() - interval '1 day') then
    return false;
  end if;
  insert into public.referrals (referee_id, referrer_id) values (v_user, v_referrer) on conflict do nothing;
  get diagnostics v_new = row_count;
  perform public.reward_referral(v_user);
  return v_new > 0;
end;
$$;

create function public.extend_bonus(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select public.ensure_referral_account(p_user);
  update public.referral_accounts
  set bonus_until = greatest(coalesce(bonus_until, now()), now()) + interval '1 month'
  where user_id = p_user;
$$;

-- Pays out once the referee has a verified email, finished onboarding and tracked a job.
create function public.reward_referral(p_referee uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_referrer uuid;
begin
  update public.referrals r set rewarded_at = now()
  where r.referee_id = p_referee and r.rewarded_at is null
    and exists (select 1 from auth.users u where u.id = p_referee and u.email_confirmed_at is not null)
    and exists (select 1 from public.application_profiles p where p.user_id = p_referee and p.onboarded_at is not null)
    and exists (select 1 from public.applications a where a.user_id = p_referee)
  returning r.referrer_id into v_referrer;
  if v_referrer is null then
    return;
  end if;
  perform public.extend_bonus(p_referee);
  if (select count(*) from public.referrals where referrer_id = v_referrer and rewarded_at is not null) <= 6 then
    perform public.extend_bonus(v_referrer);
  end if;
end;
$$;

create function public.referral_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.referrals where referee_id = new.user_id and rewarded_at is null) then
    perform public.reward_referral(new.user_id);
  end if;
  return new;
end;
$$;

create trigger applications_referral_progress after insert on public.applications
  for each row execute function public.referral_progress();
create trigger application_profiles_referral_progress after insert or update of onboarded_at on public.application_profiles
  for each row execute function public.referral_progress();

-- Pro also while a referral bonus lasts.
create or replace function public.is_pro(p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = p_user
      and s.status in ('active', 'trialing', 'past_due')
      and (s.current_period_end is null or s.current_period_end > now() - interval '3 days')
  ) or exists (
    select 1 from public.referral_accounts a where a.user_id = p_user and a.bonus_until > now()
  );
$$;

revoke execute on function public.ensure_referral_account(uuid) from public, anon, authenticated;
revoke execute on function public.extend_bonus(uuid) from public, anon, authenticated;
revoke execute on function public.reward_referral(uuid) from public, anon, authenticated;
revoke execute on function public.referral_progress() from public, anon, authenticated;
revoke execute on function public.my_referral() from public, anon;
revoke execute on function public.claim_referral(text) from public, anon;
grant execute on function public.my_referral() to authenticated;
grant execute on function public.claim_referral(text) to authenticated;
