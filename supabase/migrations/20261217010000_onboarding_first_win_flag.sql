-- First-win onboarding: half of new students get Resume, top matches, one tailored bullet, Alerts and a trial card
-- instead of the setup form and the welcome tour. Rollout is deterministic per user (see lib/flags.ts).
insert into public.feature_flags (key, enabled, rollout_percent, note)
values ('onboarding_first_win', true, 50, 'Onboarding that shows matches and one tailored bullet, then a trial card. Per-user override wins.')
on conflict (key) do nothing;
