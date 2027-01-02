-- Drop the Edge-versus-Python ingest shadow. The Python ingest is retired, and its shadow cron jobs
-- were unscheduled in 20261214000000, so nothing writes to these tables.
-- 1. monitor_tick() pruned the shadow tables. Redefine it without those two deletes first, so the
--    five-minute monitor job keeps working once they are gone. Same signature and result.
-- 2. Drop the shadow views and functions, then the tables (keys first: it references runs).

create or replace function public.monitor_tick(p_repage interval default interval '6 hours')
returns table (key text, kind text, summary text)
language sql
security definer
set search_path = ''
as $$
  -- Keep 90 days of history.
  delete from public.monitor_incidents i where i.resolved_at < now() - interval '90 days';
  delete from public.monitor_errors e where e.created_at < now() - interval '90 days';
  delete from public.ingest_runs r where r.started_at < now() - interval '30 days';

  with breach as (
    select c.key, c.summary from public.monitor_checks() c where c.breached
  ),
  resolved as (
    update public.monitor_incidents i set resolved_at = now()
    where i.resolved_at is null and not exists (select 1 from breach b where b.key = i.key)
    returning i.key, i.summary
  ),
  repaged as (
    update public.monitor_incidents i set last_paged_at = now(), summary = b.summary
    from breach b
    where i.key = b.key and i.resolved_at is null and i.last_paged_at < now() - p_repage
    returning i.key, i.summary
  ),
  opened as (
    insert into public.monitor_incidents (key, summary)
    select b.key, b.summary from breach b
    where not exists (select 1 from public.monitor_incidents i where i.key = b.key and i.resolved_at is null)
    returning key, summary
  )
  select o.key, 'open', o.summary from opened o
  union all select r.key, 'repage', r.summary from repaged r
  union all select r.key, 'resolved', r.summary from resolved r;
$$;

drop view if exists public.ingest_shadow_diff;
drop view if exists public.ingest_shadow_health;

drop function if exists public.ingest_shadow_start(integer, integer, text, integer);
drop function if exists public.ingest_shadow_finish(uuid, text, jsonb, jsonb);
drop function if exists public.ingest_shadow_known_keys(text, integer);

drop table if exists public.ingest_shadow_keys;
drop table if exists public.ingest_shadow_runs;
