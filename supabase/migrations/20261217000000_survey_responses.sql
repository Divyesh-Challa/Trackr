-- Day-7 survey: one answer set per account. Users insert and read only their own row (read powers the data
-- export); no update or delete. Rows cascade away with the account.
create table public.survey_responses (
  user_id uuid primary key references auth.users (id) on delete cascade,
  disappointment text not null check (disappointment in ('very', 'somewhat', 'not')),
  main_benefit text check (char_length(main_benefit) <= 1000),
  improvement text check (char_length(improvement) <= 1000),
  who_benefits text check (char_length(who_benefits) <= 1000),
  created_at timestamptz not null default now()
);

alter table public.survey_responses enable row level security;
create policy "insert own survey response" on public.survey_responses
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "read own survey response" on public.survey_responses
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.survey_responses from anon, authenticated;
grant select, insert on public.survey_responses to authenticated;

-- survey_dismissed keeps a dismissed prompt from returning on another device. survey_answered already exists.
alter table public.events drop constraint events_name_check;
alter table public.events add constraint events_name_check check (name in (
  'alert_delivered', 'alert_opened', 'apply_click',
  'trial_card_step', 'trial_card_abandoned', 'watch_set',
  'onboarding_step', 'onboarding_done', 'first_save', 'pricing_view', 'checkout_start',
  'invite_shown', 'invite_copied', 'share_created', 'survey_answered', 'survey_dismissed',
  'trial_started', 'trial_converted', 'subscription_canceled'
));
