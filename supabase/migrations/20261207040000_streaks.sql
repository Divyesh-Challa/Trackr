-- Streaks (days with real job-search activity, Toronto time) and an opt-in weekly leaderboard by handle.
alter table public.profiles
  add column handle text unique check (handle ~ '^[a-z0-9_]{3,20}$'),
  add column leaderboard_opt_in boolean not null default false;

-- A day counts if the user tracked or applied to a job, wrote a practice answer of 50+ characters, or tailored a resume.
-- The current streak survives until the end of the day after the last active day.
create function public.my_streak()
returns table (current_days integer, best_days integer, active_today boolean)
language sql stable security invoker set search_path = ''
as $$
  with today as (select (now() at time zone 'America/Toronto')::date as t),
  days as (
    select (created_at at time zone 'America/Toronto')::date as d from public.applications where user_id = (select auth.uid())
    union select applied_at from public.applications where user_id = (select auth.uid()) and applied_at is not null
    union select (created_at at time zone 'America/Toronto')::date from public.practice_answers
      where user_id = (select auth.uid()) and char_length(answer) >= 50
    union select (created_at at time zone 'America/Toronto')::date from public.ai_usage
      where user_id = (select auth.uid()) and feature = 'tailor'
  ),
  valid as (select d from days, today where d <= t),
  spans as (
    select max(d) as last_day, count(*)::integer as n
    from (select d, d - (row_number() over (order by d))::integer as grp from valid) r
    group by grp
  )
  select
    coalesce((select n from spans, today where last_day >= t - 1), 0),
    coalesce((select max(n) from spans), 0),
    exists (select 1 from valid, today where d = t);
$$;
revoke execute on function public.my_streak() from public, anon;
grant execute on function public.my_streak() to authenticated;

-- Top 20 opted-in handles this week (Monday, Toronto). Returns handles only, never user ids.
-- A practice question counts once per day, so repeating one answer can't farm points.
create function public.leaderboard_week()
returns table (rank integer, handle text, answers integer, applied integer, is_me boolean)
language sql stable security definer set search_path = ''
as $$
  with wk as (select date_trunc('week', now() at time zone 'America/Toronto') as since),
  people as (select id, handle from public.profiles where leaderboard_opt_in and handle is not null),
  a as (
    select user_id, count(distinct (question_id, (created_at at time zone 'America/Toronto')::date))::integer as n
    from public.practice_answers, wk
    where (created_at at time zone 'America/Toronto') >= since and char_length(answer) >= 50
    group by user_id
  ),
  ap as (
    select user_id, count(*)::integer as n
    from public.applications, wk
    where applied_at >= since::date and applied_at <= (now() at time zone 'America/Toronto')::date
    group by user_id
  ),
  scored as (
    select p.handle, coalesce(a.n, 0) as answers, coalesce(ap.n, 0) as applied, p.id = (select auth.uid()) as is_me
    from people p left join a on a.user_id = p.id left join ap on ap.user_id = p.id
    where coalesce(a.n, 0) + coalesce(ap.n, 0) > 0
  )
  select (row_number() over (order by answers + applied desc, handle))::integer, handle, answers, applied, is_me
  from scored order by 1 limit 20;
$$;
revoke execute on function public.leaderboard_week() from public, anon;
grant execute on function public.leaderboard_week() to authenticated;
