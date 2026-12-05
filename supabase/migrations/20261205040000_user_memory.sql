-- AI memory: short facts the user wants Trackr's AI to know (preferences, context). Added by the user,
-- or proposed by Scout / an MCP client and saved by the user. Injected into Scout and the apply kit.

create table public.user_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  fact text not null check (length(trim(fact)) between 2 and 300),
  source text not null default 'user' check (source in ('user', 'assistant')),
  created_at timestamptz not null default now()
);
create index user_memory_user_idx on public.user_memory (user_id, created_at);

alter table public.user_memory enable row level security;
create policy "user_memory: owner can read" on public.user_memory for select to authenticated
  using (user_id = (select auth.uid()));
create policy "user_memory: owner can insert" on public.user_memory for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "user_memory: owner can update" on public.user_memory for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "user_memory: owner can delete" on public.user_memory for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.user_memory from anon, authenticated;
grant select, insert, delete on public.user_memory to authenticated;
grant update (fact) on public.user_memory to authenticated;

-- Keeps prompts small and stops a runaway client: at most 100 facts per user.
create function public.user_memory_cap()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.user_memory where user_id = new.user_id) >= 100 then
    raise exception 'You can keep up to 100 memories. Delete one first.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger user_memory_cap before insert on public.user_memory
  for each row execute function public.user_memory_cap();
