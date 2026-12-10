-- Feature flags: global rows plus per-user overrides. Writes are service role only.
create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  rollout_percent int not null default 0 check (rollout_percent between 0 and 100),
  note text,
  updated_at timestamptz not null default now()
);

create table public.feature_flag_overrides (
  key text not null references public.feature_flags (key) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  enabled boolean not null,
  primary key (key, user_id)
);
create index feature_flag_overrides_user_idx on public.feature_flag_overrides (user_id);

alter table public.feature_flags enable row level security;
alter table public.feature_flag_overrides enable row level security;

create policy "flags readable by signed-in users" on public.feature_flags
  for select to authenticated using (true);
create policy "own overrides readable" on public.feature_flag_overrides
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.feature_flags, public.feature_flag_overrides from anon, authenticated;
grant select on public.feature_flags, public.feature_flag_overrides to authenticated;
