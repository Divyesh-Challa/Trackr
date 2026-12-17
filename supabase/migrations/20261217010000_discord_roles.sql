-- New open roles posted to a Discord channel by the Edge ingest lanes. A role is claimed once
-- (jobs.discord_posted_at), at most one batch per 5 minutes across all lanes, and handed back when
-- Discord answers HTTP 429 so the next batch carries it.

alter table public.jobs add column discord_posted_at timestamptz;

-- One row: the earliest moment the next batch may go out. Only the claim functions touch it.
create table public.discord_post_state (
  id boolean primary key default true check (id),
  next_post_at timestamptz not null default '-infinity'
);
insert into public.discord_post_state default values;
alter table public.discord_post_state enable row level security;
revoke all on public.discord_post_state from anon, authenticated;

-- Up to p_max_jobs roles first seen in the last 2 hours and not posted yet, oldest first, none when a batch
-- went out (or Discord asked us to wait) within p_min_interval_s. Claims as a side effect.
create or replace function public.ingest_claim_discord(p_max_jobs integer default 10, p_min_interval_s integer default 300)
returns table (job_id uuid, title text, company_name text, city text, province text, work_model public.work_model, term text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  due timestamptz;
  ids uuid[];
begin
  -- The row lock serializes concurrent lanes: the second waits, then sees the window already used.
  select s.next_post_at into due from public.discord_post_state s where s.id for update;
  if due > now() then return; end if;

  select coalesce(array_agg(c.id), '{}') into ids from (
    select j.id from public.jobs j
    where j.discord_posted_at is null and j.is_active and j.first_seen_at > now() - interval '2 hours'
    order by j.first_seen_at, j.id
    limit greatest(p_max_jobs, 0)
    for update skip locked
  ) c;
  if cardinality(ids) = 0 then return; end if;

  update public.jobs set discord_posted_at = now() where id = any (ids);
  update public.discord_post_state set next_post_at = now() + make_interval(secs => p_min_interval_s) where id;

  return query
    select j.id, j.title, j.company_name, j.city, j.province, j.work_model, j.term
    from public.jobs j where j.id = any (ids) order by j.first_seen_at, j.id;
end;
$$;

-- Discord answered 429: the roles go back to the queue and nothing posts before the wait is over.
create or replace function public.ingest_defer_discord(p_job_ids uuid[], p_retry_after_s integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.jobs set discord_posted_at = null where id = any (p_job_ids);
  update public.discord_post_state
  set next_post_at = greatest(next_post_at, now() + make_interval(secs => greatest(p_retry_after_s, 0)))
  where id;
$$;

revoke execute on function public.ingest_claim_discord(integer, integer) from public, anon, authenticated;
revoke execute on function public.ingest_defer_discord(uuid[], integer) from public, anon, authenticated;
grant execute on function public.ingest_claim_discord(integer, integer) to trackr_ingest, service_role;
grant execute on function public.ingest_defer_discord(uuid[], integer) to trackr_ingest, service_role;
