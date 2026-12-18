-- First-win onboarding: half of new students get Resume, top matches, one tailored bullet, Alerts and a trial card
-- instead of the setup form and the welcome tour. Rollout is deterministic per user (see lib/flags.ts).
insert into public.feature_flags (key, enabled, rollout_percent, note)
values ('onboarding_first_win', true, 50, 'Onboarding that shows matches and one tailored bullet, then a trial card. Per-user override wins.')
on conflict (key) do nothing;

-- heard_prompt_dismissed keeps the one-time "How you found us" prompt on Home from returning on another device.
-- It extends the current list in place rather than restating it, so other migrations' event names survive in any order.
do $$
declare def text;
begin
  select pg_get_constraintdef(oid) into def from pg_constraint
   where conrelid = 'public.events'::regclass and conname = 'events_name_check';
  if def not like '%heard_prompt_dismissed%' then
    alter table public.events drop constraint events_name_check;
    execute 'alter table public.events add constraint events_name_check '
      || replace(def, '''trial_card_step''::text', '''trial_card_step''::text, ''heard_prompt_dismissed''::text');
  end if;
end $$;

-- first_save is written where applications are created, so every path (feed, board, apply kit, MCP, import)
-- counts the same way and the 50% experiment's saved_24h metric is not skewed by which screen saved first.
-- Statement-level so a multi-row insert (CSV import) is judged against rows that existed before it.
create function public.log_first_save()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Serialize a user's first inserts (in a fixed order, so two imports cannot deadlock) so two quick saves log one event.
  perform pg_advisory_xact_lock(hashtext('first_save:' || u.user_id::text))
    from (select distinct user_id from new_rows order by user_id) u;
  insert into public.events (user_id, name, props)
  select u.user_id, 'first_save', '{"source":"application"}'::jsonb
    from (select distinct user_id from new_rows) u
   where not exists (select 1 from public.applications a where a.user_id = u.user_id and a.id not in (select id from new_rows))
     and not exists (select 1 from public.events e where e.user_id = u.user_id and e.name = 'first_save');
  return null;
end;
$$;
revoke all on function public.log_first_save() from public, anon, authenticated;

create trigger applications_first_save after insert on public.applications
  referencing new table as new_rows
  for each statement execute function public.log_first_save();
