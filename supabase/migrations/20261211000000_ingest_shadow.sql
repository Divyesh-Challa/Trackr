-- Edge Function shadow lane (spec PR 2, feat/ingest-edge-shadow).
--
-- 1. The row-returning ingest functions take a key cursor (p_after, p_limit) and return rows in key
--    order, so a PostgREST client (capped at 1,000 rows a response) can page them without repeats or
--    gaps. Called with no arguments they return everything, as the Python store expects.
-- 2. ingest_claim_alerts claims at most p_max_jobs postings per call, so one call's rows stay small
--    enough to arrive in a single response (it claims as a side effect, so it can never be paged).
-- 3. ingest_shadow_runs / ingest_shadow_keys record what the Edge Function's dry-run fast lane saw,
--    and ingest_shadow_diff / ingest_shadow_health compare it with the live Python lane for gate T9.

-- 1. Cursor-paged reads. Dropped first: the signatures change.
drop function public.ingest_known_postings();
create function public.ingest_known_postings(p_after text default null, p_limit integer default null)
returns table (key text, job_url text, company_name text, title text, city text, province text, is_active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select job_url_canonical, job_url, company_name, title, city, province, is_active
  from public.jobs
  where p_after is null or job_url_canonical > p_after
  order by job_url_canonical
  limit p_limit;
$$;

drop function public.ingest_active_ats_postings();
create function public.ingest_active_ats_postings(p_after text default null, p_limit integer default null)
returns table (key text, job_url text, company_name text, company_size text)
language sql
stable
security definer
set search_path = ''
as $$
  select job_url_canonical, job_url, company_name, company_size
  from public.jobs
  where is_active
    and source in ('greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'recruitee')
    and (p_after is null or job_url_canonical > p_after)
  order by job_url_canonical
  limit p_limit;
$$;

drop function public.ingest_described_keys();
create function public.ingest_described_keys(p_after text default null, p_limit integer default null)
returns table (key text)
language sql
stable
security definer
set search_path = ''
as $$
  select job_url_canonical
  from public.jobs
  where is_active and description_md is not null
    and (p_after is null or job_url_canonical > p_after)
  order by job_url_canonical
  limit p_limit;
$$;

-- 2. Same matching as before; the claim now takes the oldest p_max_jobs unalerted postings. Any left
-- over are claimed by the next run (they stay eligible for an hour after first sight).
drop function public.ingest_claim_alerts();
create function public.ingest_claim_alerts(p_max_jobs integer default 50)
returns table (endpoint text, p256dh text, auth text, job_id uuid, title text, company_name text, place text)
language sql
security definer
set search_path = ''
as $$
  with claimed as (
    update public.jobs set alerted_at = now()
    where id in (
      select id from public.jobs
      where alerted_at is null and is_active and first_seen_at > now() - interval '1 hour'
      order by first_seen_at, id
      limit p_max_jobs
      for update skip locked
    )
    returning id, title, company_name, city, province, work_model, disciplines
  ),
  matches as (
    select distinct s.user_id, j.id as job_id
    from claimed j
    join public.push_subscriptions s on true
    join public.profiles p on p.id = s.user_id
    where (cardinality(p.target_provinces) = 0 or j.province = any (p.target_provinces) or j.work_model = 'remote')
      and (cardinality(p.target_roles) = 0 or exists (
        select 1 from unnest(p.target_roles) r
        where length(trim(r)) > 1 and (j.title ilike '%' || trim(r) || '%' or lower(trim(r)) = any (j.disciplines))
      ))
  ),
  ranked as (
    select m.*, public.is_pro(m.user_id) as pro,
      row_number() over (partition by m.user_id order by m.job_id)
        + (select count(*) from public.alert_sends a
           where a.user_id = m.user_id
             and a.sent_at >= date_trunc('day', now() at time zone 'America/Toronto') at time zone 'America/Toronto') as nth_today
    from matches m
  ),
  sendable as (select user_id, job_id, pro from ranked where pro or nth_today <= 3),
  logged as (
    insert into public.alert_sends (user_id, job_id) select user_id, job_id from sendable where not pro
  ),
  pruned as (delete from public.alert_sends where sent_at < now() - interval '2 days')
  select s.endpoint, s.p256dh, s.auth, j.id, j.title, j.company_name,
         case when j.work_model = 'remote' then 'Remote' else coalesce(j.city, j.province, 'Canada') end
  from sendable x
  join claimed j on j.id = x.job_id
  join public.push_subscriptions s on s.user_id = x.user_id;
$$;

-- 3. Shadow lane.
create table public.ingest_shadow_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'succeeded', 'partial', 'failed')),
  -- A sweep is split into `shards` calls by company (each under the per-request CPU and memory limits).
  shard integer not null default 0,
  shards integer not null default 1 check (shards > 0 and shard >= 0 and shard < shards),
  wall_ms integer,
  seen integer,
  new_keys integer,
  stats jsonb not null default '{}'
);
create index ingest_shadow_runs_started_idx on public.ingest_shadow_runs (started_at);

-- One row per posting the shadow lane has ever kept: when it first and last saw it, whether it was new
-- (not stored and not a repost of a shown role) at first sight, and a hash of the record it would write.
create table public.ingest_shadow_keys (
  key text primary key,
  source text not null,
  company_name text not null,
  title text not null,
  hash text not null,
  new_when_seen boolean not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  hash_changed_at timestamptz,
  first_run_id uuid references public.ingest_shadow_runs (id) on delete set null
);
create index ingest_shadow_keys_first_seen_idx on public.ingest_shadow_keys (first_seen_at);
create index ingest_shadow_keys_first_run_idx on public.ingest_shadow_keys (first_run_id);

alter table public.ingest_shadow_runs enable row level security;
alter table public.ingest_shadow_keys enable row level security;
revoke all on public.ingest_shadow_runs, public.ingest_shadow_keys from public, anon, authenticated;

create function public.ingest_shadow_start(p_shard integer default 0, p_shards integer default 1)
returns table (id uuid, started_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  insert into public.ingest_shadow_runs (shard, shards) values (p_shard, p_shards) returning id, started_at;
$$;

-- p_keys: [{key, source, company_name, title, hash, is_new}]. Prunes keys unseen for 14 days and runs
-- older than 30 days.
create function public.ingest_shadow_finish(p_id uuid, p_status text, p_stats jsonb, p_keys jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.ingest_shadow_keys as t (key, source, company_name, title, hash, new_when_seen, first_run_id)
  select distinct on (k.key) k.key, k.source, k.company_name, k.title, k.hash, coalesce(k.is_new, false), p_id
  from jsonb_to_recordset(coalesce(p_keys, '[]')) as k (
    key text, source text, company_name text, title text, hash text, is_new boolean
  )
  where k.key is not null
  order by k.key
  on conflict (key) do update set
    source = excluded.source,
    company_name = excluded.company_name,
    title = excluded.title,
    hash = excluded.hash,
    hash_changed_at = case when t.hash <> excluded.hash then now() else t.hash_changed_at end,
    last_seen_at = now();

  update public.ingest_shadow_runs r set
    finished_at = now(),
    status = p_status,
    wall_ms = (extract(epoch from now() - r.started_at) * 1000)::integer,
    seen = jsonb_array_length(coalesce(p_keys, '[]')),
    new_keys = (select count(*) from jsonb_array_elements(coalesce(p_keys, '[]')) e where (e ->> 'is_new')::boolean),
    stats = coalesce(p_stats, '{}')
  where r.id = p_id;

  delete from public.ingest_shadow_keys where last_seen_at < now() - interval '14 days';
  delete from public.ingest_shadow_runs where started_at < now() - interval '30 days';
end;
$$;

-- Postings first seen in the last 24 hours by either lane, from the sources both lanes scan.
-- found_by: 'both', 'python' (the Edge lane never kept it) or 'edge' (the Python lane never stored it).
-- edge_lead_s > 0 means the Edge lane saw it first.
create view public.ingest_shadow_diff with (security_invoker = true) as
with ats as (
  select unnest(array['greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'recruitee']) as source
),
recent as (
  select j.job_url_canonical as key from public.jobs j
  where j.first_seen_at > now() - interval '24 hours' and j.source in (select source from ats)
  union
  select k.key from public.ingest_shadow_keys k
  where k.first_seen_at > now() - interval '24 hours' and k.new_when_seen
)
select
  r.key,
  case when j.id is null then 'edge' when k.key is null then 'python' else 'both' end as found_by,
  coalesce(j.company_name, k.company_name) as company_name,
  coalesce(j.title, k.title) as title,
  coalesce(j.source, k.source) as source,
  j.first_seen_at as python_seen_at,
  k.first_seen_at as edge_seen_at,
  extract(epoch from j.first_seen_at - k.first_seen_at)::integer as edge_lead_s
from recent r
left join public.jobs j on j.job_url_canonical = r.key
left join public.ingest_shadow_keys k on k.key = r.key;

-- One row per UTC day: runs, outcomes, missed 5-minute slots and wall time per call. A slot is missed
-- unless every shard of its sweep started a run in it.
-- A run still 'running' 10 minutes after it started was killed (it hit the wall-clock limit or crashed).
create view public.ingest_shadow_health with (security_invoker = true) as
with runs as (
  select r.*, date_bin('5 minutes', r.started_at, timestamptz '2000-01-01') as slot from public.ingest_shadow_runs r
),
slots as (
  select s.slot,
    (select count(distinct r.shard) from runs r where r.slot = s.slot)
      >= coalesce((select max(r.shards) from runs r where r.slot = s.slot), 1) as covered
  from generate_series(
    date_bin('5 minutes', (select min(started_at) from public.ingest_shadow_runs), timestamptz '2000-01-01'),
    date_bin('5 minutes', now(), timestamptz '2000-01-01') - interval '5 minutes',
    interval '5 minutes'
  ) as s (slot)
),
by_slot as (
  select (slot at time zone 'UTC')::date as day, count(*) as slots, count(*) filter (where not covered) as missed_slots
  from slots group by 1
),
by_run as (
  select
    (slot at time zone 'UTC')::date as day,
    count(*) as runs,
    count(*) filter (where status in ('succeeded', 'partial')) as finished,
    count(*) filter (where status = 'partial') as partial,
    count(*) filter (where status = 'failed') as failed,
    count(*) filter (where status = 'running' and started_at < now() - interval '10 minutes') as killed,
    percentile_disc(0.95) within group (order by wall_ms) as p95_wall_ms,
    max(wall_ms) as max_wall_ms
  from runs group by 1
)
select s.day, s.slots, s.missed_slots, coalesce(r.runs, 0) as runs, coalesce(r.finished, 0) as finished,
       coalesce(r.partial, 0) as partial, coalesce(r.failed, 0) as failed, coalesce(r.killed, 0) as killed,
       r.p95_wall_ms, r.max_wall_ms
from by_slot s
left join by_run r using (day)
order by s.day;

revoke all on public.ingest_shadow_diff, public.ingest_shadow_health from public, anon, authenticated;
grant select on public.ingest_shadow_diff, public.ingest_shadow_health to service_role;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.ingest_known_postings(text, integer)',
    'public.ingest_active_ats_postings(text, integer)',
    'public.ingest_described_keys(text, integer)',
    'public.ingest_claim_alerts(integer)',
    'public.ingest_shadow_start(integer, integer)',
    'public.ingest_shadow_finish(uuid, text, jsonb, jsonb)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to trackr_ingest, service_role', fn);
  end loop;
end;
$$;

-- Run the Edge Function every 5 minutes beside the Python fast lane, which stays live: one call per
-- shard, 4 shards (measured 2026-12-10: a whole sweep is ~215 requests, ~108 MB of JSON and ~1.7 s of
-- CPU in one isolate, too close to the 2 s per-request CPU limit). Inert until the
-- vault has `ingest_fast_url` (https://<ref>.supabase.co/functions/v1/ingest-fast) and
-- `ingest_cron_secret` (the same value as the function's INGEST_CRON_SECRET).
select cron.schedule('ingest-shadow', '*/5 * * * *', $$
  select net.http_post(
    url := u.decrypted_secret,
    headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Content-Type', 'application/json'),
    body := jsonb_build_object('shard', g.shard, 'shards', 4),
    timeout_milliseconds := 10000
  )
  from vault.decrypted_secrets u, vault.decrypted_secrets s, generate_series(0, 3) as g (shard)
  where u.name = 'ingest_fast_url' and s.name = 'ingest_cron_secret'
$$);
