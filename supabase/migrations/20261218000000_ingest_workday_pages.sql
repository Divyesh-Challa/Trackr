-- Close Workday roles whose page is gone. The Workday lane only inserts new postings, the hourly full
-- pass never searches Workday, and a Workday search shows only one page per keyword, so a posting missing
-- from it may still be open: until now a closed Workday role stayed listed until its term started.
--
-- Now the Workday lane also checks each of its postings' own page on a slow rotation: a day after the
-- posting was first seen, then daily. Checks run inside the lane's lease and request budget, so they share
-- Workday's one-request-every-2-seconds pacing with the tenant searches. A page Workday says is gone is
-- checked once more an hour later, and a second miss in a row closes the posting, the same two-miss rule
-- ingest_mark_missing uses for boards that list every posting.

-- One row per Workday-lane posting that has been claimed for a check.
create table public.ingest_workday_pages (
  job_id uuid primary key references public.jobs (id) on delete cascade,
  due_at timestamptz not null,
  misses integer not null default 0 check (misses >= 0)
);

alter table public.ingest_workday_pages enable row level security;
revoke all on public.ingest_workday_pages from public, anon, authenticated;

-- Up to p_max active Workday-lane postings due a page check, each pushed back p_period_min. A posting
-- with no row yet is due p_period_min after it was first seen. A posting waiting to confirm a miss goes
-- first, then the longest overdue. Only the call holding the Workday lease may check, because every
-- Workday request shares one rate limit, so with the lease free this claims nothing.
create function public.ingest_workday_pages_due(p_max integer, p_period_min integer)
returns table (job_id uuid, job_url text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.ingest_workday_lease where id and held_until > now()) then
    return;
  end if;

  -- A closed or reopened posting starts over.
  delete from public.ingest_workday_pages p using public.jobs j where j.id = p.job_id and not j.is_active;

  return query
  with due as (
    select j.id, j.job_url
    from public.jobs j
    left join public.ingest_workday_pages p on p.job_id = j.id
    where j.is_active and j.source = 'workday'
      and coalesce(p.due_at, j.first_seen_at + make_interval(mins => p_period_min)) <= now()
    order by coalesce(p.misses, 0) > 0 desc,
      coalesce(p.due_at, j.first_seen_at + make_interval(mins => p_period_min)), j.id
    limit greatest(p_max, 0)
  ),
  stamped as (
    insert into public.ingest_workday_pages as p (job_id, due_at)
    select d.id, now() + make_interval(mins => p_period_min) from due d
    on conflict on constraint ingest_workday_pages_pkey do update set due_at = excluded.due_at
  )
  select d.id, d.job_url from due d order by d.id;
end;
$$;

-- p_results: [{job_id, found}], found true when the page is there, false when Workday says it is gone,
-- null when the check got no answer (rate limit, timeout). A miss or no answer is checked again
-- p_retry_min later; a found page clears the misses. Returns how many postings the second miss closed.
create function public.ingest_workday_pages_checked(p_results jsonb, p_retry_min integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_closed integer;
begin
  with r as (
    select x.job_id, x.found from jsonb_to_recordset(p_results) as x (job_id uuid, found boolean)
  ),
  marked as (
    update public.ingest_workday_pages p
    set misses = case when r.found then 0 when not r.found then p.misses + 1 else p.misses end,
        due_at = case when r.found then p.due_at else now() + make_interval(mins => p_retry_min) end
    from r
    where p.job_id = r.job_id
    returning p.job_id, p.misses
  ),
  closed as (
    update public.jobs j set is_active = false
    from marked m
    where j.id = m.job_id and m.misses >= 2 and j.is_active and j.source = 'workday'
    returning 1
  )
  select count(*)::integer into v_closed from closed;
  return v_closed;
end;
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.ingest_workday_pages_due(integer, integer)',
    'public.ingest_workday_pages_checked(jsonb, integer)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to trackr_ingest, service_role', fn);
  end loop;
end;
$$;
