-- Launch metrics without a third-party tracker: where each account came from (first-touch UTM tags or the
-- referring site, saved once at sign-up) and which days each user was active (one row per day). The
-- service-role-only launch_metrics() turns them into sign-ups and week-2 retention per weekly cohort.

create table public.signup_sources (
  user_id uuid primary key references auth.users (id) on delete cascade,
  source text check (char_length(source) <= 100),
  medium text check (char_length(medium) <= 100),
  campaign text check (char_length(campaign) <= 100),
  referrer text check (char_length(referrer) <= 100),
  landing text check (char_length(landing) <= 100),
  created_at timestamptz not null default now()
);
alter table public.signup_sources enable row level security;
create policy "signup_sources: owner can read" on public.signup_sources for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.signup_sources from anon, authenticated;
grant select on public.signup_sources to authenticated;

create table public.user_activity (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
alter table public.user_activity enable row level security;
create policy "user_activity: owner can read" on public.user_activity for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.user_activity from anon, authenticated;
grant select on public.user_activity to authenticated;

-- Saved once, at the first sign-in, and only for accounts under a day old.
create function public.record_signup_source(p_source text, p_medium text, p_campaign text, p_referrer text, p_landing text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.signup_sources (user_id, source, medium, campaign, referrer, landing)
  select u.id, left(nullif(p_source, ''), 100), left(nullif(p_medium, ''), 100), left(nullif(p_campaign, ''), 100),
         left(nullif(p_referrer, ''), 100), left(nullif(p_landing, ''), 100)
  from auth.users u
  where u.id = auth.uid() and u.created_at > now() - interval '1 day'
  on conflict do nothing;
$$;

create function public.touch_activity()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.user_activity (user_id, day)
  select auth.uid(), (now() at time zone 'America/Toronto')::date
  where auth.uid() is not null
  on conflict do nothing;
$$;

-- Per weekly sign-up cohort and source: sign-ups, how many are old enough to judge week 2 (14+ days),
-- and how many of those came back on days 7-13. Invite sign-ups count as 'invite'.
create function public.launch_metrics()
returns table (cohort_week date, source text, signups integer, eligible integer, retained_w2 integer)
language sql
stable
security definer
set search_path = ''
as $$
  with users as (
    select u.id, u.created_at,
           coalesce(s.source, case when r.referee_id is not null then 'invite' end, s.referrer, 'direct') as source
    from auth.users u
    left join public.signup_sources s on s.user_id = u.id
    left join public.referrals r on r.referee_id = u.id
  )
  select date_trunc('week', u.created_at at time zone 'America/Toronto')::date,
         u.source,
         count(*)::integer,
         count(*) filter (where u.created_at <= now() - interval '14 days')::integer,
         count(*) filter (where u.created_at <= now() - interval '14 days' and exists (
           select 1 from public.user_activity a
           where a.user_id = u.id
             and a.day between (u.created_at at time zone 'America/Toronto')::date + 7
                           and (u.created_at at time zone 'America/Toronto')::date + 13
         ))::integer
  from users u
  group by 1, 2
  order by 1 desc, 3 desc;
$$;

revoke execute on function public.record_signup_source(text, text, text, text, text) from public, anon;
revoke execute on function public.touch_activity() from public, anon;
revoke execute on function public.launch_metrics() from public, anon, authenticated;
grant execute on function public.record_signup_source(text, text, text, text, text) to authenticated;
grant execute on function public.touch_activity() to authenticated;
grant execute on function public.launch_metrics() to service_role;
