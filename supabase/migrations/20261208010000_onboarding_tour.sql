-- Optional "how did you hear about us" answer (kept beside the UTM columns) and the welcome-tour stamp.

alter table public.signup_sources
  add column heard_from text check (heard_from in ('friend', 'school', 'linkedin', 'social', 'community', 'search', 'other'));

-- signup_sources is read-only for users, so the answer goes through this: it touches only the caller's row
-- and only heard_from, so the UTM columns recorded at sign-up are never overwritten.
create function public.set_heard_from(p_heard_from text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.signup_sources (user_id, heard_from)
  select auth.uid(), p_heard_from where auth.uid() is not null
  on conflict (user_id) do update set heard_from = excluded.heard_from;
$$;
revoke all on function public.set_heard_from(text) from public, anon;
grant execute on function public.set_heard_from(text) to authenticated;

-- Set when the user finishes or skips the welcome tour; null means it hasn't been shown yet.
alter table public.profiles add column toured_at timestamptz;
