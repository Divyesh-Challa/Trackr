-- A full pass's list closures now spare the companies of groups whose step failed or never ran, as its
-- missing check already did. No step read those companies' boards this pass, so a board may still list
-- a role another list marks closed, and closing it would hide an open role until the next pass.
--
-- create or replace keeps the function's grants: still no one but its owner may execute it.

create or replace function public.ingest_full_close(p_pass uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pass public.ingest_full_passes;
  v_staged boolean;
  v_complete boolean;
  v_closed integer := 0;
  v_struck integer := 0;
  v_expired integer := 0;
  v_sources text[] := '{}';
  v_unfinished text[] := '{}';
  v_skip text[] := '{}';
  v_steps jsonb;
  v_id uuid;
begin
  select * into v_pass from public.ingest_full_passes where id = p_pass for update;
  if not found or v_pass.status = 'closed' then
    return null;
  end if;

  select jsonb_build_object(
      'boards', count(*) filter (where r.stats->>'step' = 'boards'),
      'failed', count(*) filter (where r.status = 'failed'),
      'errors', coalesce(sum(jsonb_array_length(coalesce(r.stats->'errors', '[]'))), 0),
      'inserted', coalesce(sum(r.inserted), 0),
      'updated', coalesce(sum(r.updated), 0),
      'deactivated', coalesce(sum(r.deactivated), 0))
  into v_steps
  from public.ingest_runs r
  where r.stats->>'lane' = 'full' and r.stats->>'pass' = p_pass::text and r.stats->>'step' in ('lists', 'boards');

  v_staged := v_pass.status = 'boards';
  v_complete := v_staged
    and not exists (select 1 from public.ingest_full_groups g where g.pass_id = p_pass and g.status <> 'done');

  -- Companies of the groups whose step failed or never ran, by their boards' and their list postings'
  -- names: no step read their boards this pass.
  select coalesce(array_agg(distinct c order by c), '{}') into v_unfinished
  from (
    select b->>'company' as c from public.ingest_full_groups g, jsonb_array_elements(g.boards) b
    where g.pass_id = p_pass and g.status <> 'done'
    union
    select r->>'company_name' from public.ingest_full_groups g, jsonb_array_elements(g.records) r
    where g.pass_id = p_pass and g.status <> 'done'
  ) x
  where c is not null;

  -- A posting a list marked closed stays open if a step saw it this pass (its board still lists it), or
  -- if its company's group did not finish (its board may still list it).
  update public.jobs set is_active = false
  where is_active and job_url_canonical = any (v_pass.closed_keys) and last_seen_at < v_pass.started_at
    and not (company_name = any (v_unfinished));
  get diagnostics v_closed = row_count;

  -- Postings no step saw get a strike, from the lists that loaded and the boards that answered. A group
  -- whose step failed or never ran protects its companies, as a board that fails does in one pass, and
  -- so do postings the lists step held back (failed_companies of its run).
  if v_staged then
    select coalesce(array_agg(distinct s order by s), '{}') into v_sources
    from (
      select unnest(v_pass.lists_ok) as s
      union
      select jsonb_array_elements_text(coalesce(r.stats->'ok_sources', '[]'))
      from public.ingest_runs r
      where r.stats->>'lane' = 'full' and r.stats->>'pass' = p_pass::text and r.stats->>'step' = 'boards'
        and r.status in ('succeeded', 'partial')
    ) x;
    select coalesce(array_agg(distinct c order by c), '{}') into v_skip
    from (
      select jsonb_array_elements_text(coalesce(r.stats->'failed_companies', '[]')) as c
      from public.ingest_runs r
      where r.stats->>'lane' = 'full' and r.stats->>'pass' = p_pass::text and r.stats->>'step' in ('lists', 'boards')
        and r.status in ('succeeded', 'partial')
      union
      select unnest(v_unfinished)
    ) x
    where c is not null;
    v_struck := public.ingest_mark_missing(v_pass.started_at, v_sources, v_skip);
  end if;
  v_expired := public.ingest_expire();

  insert into public.ingest_runs (started_at, finished_at, status, inserted, updated, deactivated, stats)
  select v_pass.started_at, now(),
    case when v_complete and (v_steps->>'errors')::integer = 0 and (v_steps->>'failed')::integer = 0
      then 'succeeded' else 'partial' end,
    (v_steps->>'inserted')::integer, (v_steps->>'updated')::integer,
    (v_steps->>'deactivated')::integer + v_closed + v_struck + v_expired,
    jsonb_build_object(
      'mode', 'full', 'lane', 'full', 'step', 'close', 'pass', p_pass, 'complete', v_complete,
      'kept_by_source', coalesce((
        select jsonb_object_agg(k.source, k.n) from (
          select e.key as source, sum(e.value::integer) as n
          from public.ingest_runs r, jsonb_each_text(coalesce(r.stats->'kept_by_source', '{}')) e
          where r.stats->>'lane' = 'full' and r.stats->>'pass' = p_pass::text and r.stats->>'step' = 'boards'
            and r.status in ('succeeded', 'partial')
          group by e.key
        ) k), '{}'),
      'kept', coalesce((
        select sum((r.stats->>'kept')::integer)
        from public.ingest_runs r
        where r.stats->>'lane' = 'full' and r.stats->>'pass' = p_pass::text and r.stats->>'step' = 'boards'
          and r.status in ('succeeded', 'partial')), 0),
      'ok_sources', to_jsonb(v_sources),
      'failed_companies', to_jsonb(v_skip),
      'closed_in_lists', cardinality(v_pass.closed_keys),
      'deactivated', jsonb_build_object('closed', v_closed, 'missing', v_struck, 'expired', v_expired),
      'groups', (
        select jsonb_build_object(
          'done', count(*) filter (where g.status = 'done'),
          'not_done', count(*) filter (where g.status <> 'done'))
        from public.ingest_full_groups g where g.pass_id = p_pass),
      'minutes', round(extract(epoch from now() - v_pass.started_at) / 60),
      'steps', v_steps)
  returning id into v_id;

  update public.ingest_full_passes set status = 'closed', closed_at = now() where id = p_pass;

  delete from public.ingest_full_passes where started_at < now() - interval '1 day';
  delete from public.ingest_short_links where resolved_at < now() - interval '30 days';
  delete from public.ingest_board_sizes where measured_at < now() - interval '30 days';
  delete from public.ingest_runs where started_at < now() - interval '30 days';
  return v_id;
end;
$$;
