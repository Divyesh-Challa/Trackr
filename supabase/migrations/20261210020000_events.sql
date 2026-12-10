-- Minimal product event log. Users insert and read only their own rows (read powers the data export); no update or delete.
create table public.events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete cascade,
  name text not null check (name in (
    'alert_delivered', 'alert_opened', 'apply_click',
    'trial_card_step', 'trial_card_abandoned', 'watch_set'
  )),
  props jsonb not null default '{}' check (pg_column_size(props) < 2048),
  created_at timestamptz not null default now()
);
create index events_name_created_idx on public.events (name, created_at);
create index events_user_idx on public.events (user_id);

alter table public.events enable row level security;
create policy "insert own events" on public.events
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "read own events" on public.events
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.events from anon, authenticated;
grant select, insert on public.events to authenticated;
