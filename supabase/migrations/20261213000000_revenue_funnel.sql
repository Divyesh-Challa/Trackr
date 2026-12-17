-- Revenue funnel without a third-party tracker: widen the events name list and add the service-role-only
-- revenue_funnel(), which follows each weekly sign-up cohort from sign-up to paid.

alter table public.events drop constraint events_name_check;
alter table public.events add constraint events_name_check check (name in (
  'alert_delivered', 'alert_opened', 'apply_click',
  'trial_card_step', 'trial_card_abandoned', 'watch_set',
  'onboarding_step', 'onboarding_done', 'first_save', 'pricing_view', 'checkout_start',
  'invite_shown', 'invite_copied', 'share_created', 'survey_answered',
  'trial_started', 'trial_converted', 'subscription_canceled'
));

-- The three billing events are written only by the Stripe webhook (service role). A signed-in user could
-- otherwise forge a trial or a payment into the funnel.
drop policy "insert own events" on public.events;
create policy "insert own events" on public.events
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and name not in ('trial_started', 'trial_converted', 'subscription_canceled')
  );

-- Per weekly sign-up cohort (America/Toronto) and source. Each step counts users who ever did it, except
-- where the name says otherwise: saved_24h is a first_save within 24 hours of sign-up and active_day1 is
-- activity on the calendar day after sign-up. ai_cost_per_pro_usd is the last 30 days of ai_usage.cost_usd
-- divided by the cohort's current Pro users (active, trialing or past_due), null when it has none.
create function public.revenue_funnel()
returns table (
  cohort_week date, source text, signups integer, onboarded integer, saved_24h integer, active_day1 integer,
  viewed_pricing integer, started_checkout integer, started_trial integer, paid_after_trial integer,
  canceled integer, pro_users integer, ai_cost_per_pro_usd numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with users as (
    select u.id, u.created_at,
           coalesce(s.source, case when r.referee_id is not null then 'invite' end, s.referrer, 'direct') as source,
           (u.created_at at time zone 'America/Toronto')::date as signup_day,
           coalesce(sub.status in ('active', 'trialing', 'past_due'), false) as is_pro
    from auth.users u
    left join public.signup_sources s on s.user_id = u.id
    left join public.referrals r on r.referee_id = u.id
    left join public.subscriptions sub on sub.user_id = u.id
  ),
  ai as (
    select user_id, sum(cost_usd) as cost
    from public.ai_usage
    where created_at > now() - interval '30 days'
    group by user_id
  )
  select date_trunc('week', u.created_at at time zone 'America/Toronto')::date,
         u.source,
         count(*)::integer,
         count(*) filter (where exists (select 1 from public.events e where e.user_id = u.id and e.name = 'onboarding_done'))::integer,
         count(*) filter (where exists (select 1 from public.events e where e.user_id = u.id and e.name = 'first_save'
                                          and e.created_at <= u.created_at + interval '24 hours'))::integer,
         count(*) filter (where exists (select 1 from public.user_activity a where a.user_id = u.id and a.day = u.signup_day + 1))::integer,
         count(*) filter (where exists (select 1 from public.events e where e.user_id = u.id and e.name = 'pricing_view'))::integer,
         count(*) filter (where exists (select 1 from public.events e where e.user_id = u.id and e.name = 'checkout_start'))::integer,
         count(*) filter (where exists (select 1 from public.events e where e.user_id = u.id and e.name = 'trial_started'))::integer,
         count(*) filter (where exists (select 1 from public.events e where e.user_id = u.id and e.name = 'trial_converted'))::integer,
         count(*) filter (where exists (select 1 from public.events e where e.user_id = u.id and e.name = 'subscription_canceled'))::integer,
         count(*) filter (where u.is_pro)::integer,
         round(sum(ai.cost) filter (where u.is_pro) / nullif(count(*) filter (where u.is_pro), 0), 4)
  from users u
  left join ai on ai.user_id = u.id
  group by 1, 2
  order by 1 desc, 3 desc;
$$;

revoke execute on function public.revenue_funnel() from public, anon, authenticated;
grant execute on function public.revenue_funnel() to service_role;
