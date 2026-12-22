-- Run the hourly full ingest pass on Edge Functions, split into steps that each fit one request, and stop
-- dispatching the GitHub workflow for it.
--
-- One pass sweeps about 1,300 company boards (about 830 MB of JSON, measured 2026-12-17) plus the
-- aggregator lists: about 11 s of CPU, against 2 s per Edge Function worker (it retires a worker at 1 s
-- and stops it at 2 s) and 256 MB of memory. So a pass is a queue:
--   1. The lists step fetches the lists, resolves their short links, works out every board to sweep and
--      stages them as groups (one company's boards and the list postings that belong with them, so one
--      step sees every record that can merge or collapse together), with each group's estimated cost.
--   2. Board steps claim queued groups, heaviest first, up to the CPU and time their worker has left
--      and the JSON one step may hold, sweep them, write what they found and send alerts.
--   3. When no group is left, the pass closes in SQL: list closures, the two-strike missing check
--      (sparing the companies of every step that did not finish, so a stopped step never strikes
--      postings it did not see) and expiry, summed into one `full` row in ingest_runs for the monitors.
-- pg_cron ticks every minute and calls the function only when a step is ready; one step runs at a time.

create table public.ingest_full_passes (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  status text not null default 'lists' check (status in ('lists', 'boards', 'closed')),
  -- Lists that loaded this pass: only they can strike postings missing from them.
  lists_ok text[] not null default '{}',
  -- Postings a list marked closed this pass.
  closed_keys text[] not null default '{}',
  closed_at timestamptz
);
create index ingest_full_passes_started_idx on public.ingest_full_passes (started_at);

create table public.ingest_full_groups (
  pass_id uuid not null references public.ingest_full_passes (id) on delete cascade,
  seq integer not null,
  -- Estimated CPU (ms) and wall time (ms) to sweep the group's boards, from their last measured size,
  -- and that size (KB of JSON), which bounds a step's memory.
  cost_ms integer not null check (cost_ms >= 0),
  wall_ms integer not null check (wall_ms >= 0),
  kb integer not null default 0 check (kb >= 0),
  boards jsonb not null default '[]',
  records jsonb not null default '[]',
  status text not null default 'queued' check (status in ('queued', 'claimed', 'done', 'failed')),
  run_id uuid,
  primary key (pass_id, seq)
);
create index ingest_full_groups_run_idx on public.ingest_full_groups (run_id);

-- Each board's JSON size (KB) from its last sweep, which sizes the next pass's steps.
create table public.ingest_board_sizes (
  board text primary key,
  kb integer not null check (kb >= 0),
  measured_at timestamptz not null default now()
);

-- Where each list short link leads. Re-resolved after 7 days, dropped after 30.
create table public.ingest_short_links (
  url text primary key,
  resolved text not null,
  resolved_at timestamptz not null default now()
);

alter table public.ingest_full_passes enable row level security;
alter table public.ingest_full_groups enable row level security;
alter table public.ingest_board_sizes enable row level security;
alter table public.ingest_short_links enable row level security;
revoke all on public.ingest_full_passes, public.ingest_full_groups, public.ingest_board_sizes,
  public.ingest_short_links from public, anon, authenticated;

-- The largest boards as measured on 2026-12-17, so the first pass does not sweep two of them in one
-- worker (four of them at once peaked at about 200 MB). Later sweeps overwrite these.
insert into public.ingest_board_sizes (board, kb) values
  ('greenhouse:andurilindustries', 46193),
  ('greenhouse:spacex', 40866),
  ('greenhouse:lucidmotors', 15494),
  ('lever:cscgeneration-2', 14880),
  ('greenhouse:wppmedia', 12692),
  ('lever:veeva', 11949),
  ('greenhouse:anthropic', 10666),
  ('ashby:shield', 10476),
  ('greenhouse:rocketlab', 9907),
  ('greenhouse:cloudflare', 9800),
  ('greenhouse:langanengineeringandenvironmentalservicesllc', 7461),
  ('greenhouse:braze', 7176),
  ('greenhouse:plscareers', 6984),
  ('greenhouse:doordashusa', 6861),
  ('lever:palantir', 6046),
  ('greenhouse:sharkninjaoperatingllc', 6025),
  ('greenhouse:purestorage', 5789),
  ('greenhouse:scoutmotors', 5313),
  ('ashby:saronic', 5300),
  ('greenhouse:trueanomalyinc', 5251),
  ('greenhouse:k2spacecorporation', 5201),
  ('ashby:snowflake', 5112),
  ('workable:bask-health-1', 5074),
  ('greenhouse:castelioncorporation', 4542),
  ('ashby:harvey', 4513),
  ('greenhouse:celonis', 4346),
  ('greenhouse:verkada', 4207),
  ('ashby:crusoe', 4155),
  ('ashby:horizon3ai', 4067);

-- Close a pass: list closures for postings no step saw, the missing check, expiry, and one summary row
-- (mode `full`) in ingest_runs for the monitors. Returns that row's id.
create function public.ingest_full_close(p_pass uuid)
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

  -- A posting a list marked closed stays open if a step saw it this pass (its board still lists it).
  update public.jobs set is_active = false
  where is_active and job_url_canonical = any (v_pass.closed_keys) and last_seen_at < v_pass.started_at;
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
      select b->>'company' from public.ingest_full_groups g, jsonb_array_elements(g.boards) b
      where g.pass_id = p_pass and g.status <> 'done'
      union
      select r->>'company_name' from public.ingest_full_groups g, jsonb_array_elements(g.records) r
      where g.pass_id = p_pass and g.status <> 'done'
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

-- Housekeeping before any claim: fail steps that stopped without finishing, and close passes that have
-- nothing left to run.
create function public.ingest_full_sweep()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pass record;
begin
  -- A step whose worker was stopped (CPU, memory or wall clock) never finishes its run. Its boards are
  -- sized up so the next pass gives them more room.
  with stopped as (
    update public.ingest_runs r
    set status = 'failed', finished_at = now(),
        stats = r.stats || '{"fatal": "the step did not finish before its lease ran out (its worker was stopped)"}'
    where r.status = 'running' and r.stats->>'lane' = 'full' and r.stats->>'step' in ('lists', 'boards')
      and (r.stats->>'lease_until')::timestamptz < now()
    returning r.id
  ),
  grown as (
    insert into public.ingest_board_sizes as s (board, kb)
    select distinct lower(b->>'ats') || ':' || lower(b->>'slug'), 8192
    from public.ingest_full_groups g, jsonb_array_elements(g.boards) b
    where g.run_id in (select id from stopped) and g.status = 'claimed'
    on conflict (board) do update set kb = greatest(s.kb * 2, 8192), measured_at = now()
  )
  update public.ingest_full_groups g set status = 'failed'
  where g.run_id in (select id from stopped) and g.status = 'claimed';

  -- Groups of a step that ended without finishing them (an error after the claim).
  update public.ingest_full_groups g set status = 'failed'
  from public.ingest_runs r
  where g.run_id = r.id and g.status = 'claimed' and r.status <> 'running';

  for v_pass in
    select p.id from public.ingest_full_passes p
    where p.status <> 'closed' and (
      -- the lists step ended without staging the pass
      (p.status = 'lists' and not exists (
        select 1 from public.ingest_runs r
        where r.status = 'running' and r.stats->>'lane' = 'full' and r.stats->>'pass' = p.id::text))
      -- every group is done or failed
      or (p.status = 'boards' and not exists (
        select 1 from public.ingest_full_groups g where g.pass_id = p.id and g.status in ('queued', 'claimed')))
      -- a pass still open after 3 hours (its steps kept failing, say) closes with what it has
      or (p.started_at < now() - interval '3 hours' and not exists (
        select 1 from public.ingest_runs r
        where r.status = 'running' and r.stats->>'lane' = 'full' and r.stats->>'pass' = p.id::text)))
  loop
    update public.ingest_full_groups set status = 'failed' where pass_id = v_pass.id and status = 'queued';
    perform public.ingest_full_close(v_pass.id);
  end loop;
end;
$$;

-- Is a step running? One step runs at a time.
create function public.ingest_full_busy()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.ingest_runs r
    where r.status = 'running' and r.stats->>'lane' = 'full' and r.stats->>'step' in ('lists', 'boards'));
$$;

-- The next step for a worker, or null when none is ready (one step runs at a time, and a pass starts at
-- most once an hour). p_budget_ms and p_wall_ms are the CPU and wall time the worker can still give, and
-- p_max_kb the JSON a step may read; groups are claimed in order (heaviest first) while all three fit.
-- A fresh worker (p_fresh: it has run no step) claims at least one, so a group larger than any budget
-- still runs, alone; a worker that already ran a step claims only what fits, since its CPU adds up
-- across the calls it serves. Only a fresh worker gets a lists step. The claim holds for p_lease_s
-- seconds.
create function public.ingest_full_next(
  p_budget_ms integer, p_wall_ms integer, p_max_kb integer, p_fresh boolean, p_lease_s integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pass public.ingest_full_passes;
  v_run uuid;
  v_lease jsonb := jsonb_build_object('lease_until', now() + make_interval(secs => p_lease_s));
  v_groups jsonb;
  v_seqs integer[];
begin
  perform pg_advisory_xact_lock(hashtext('ingest_full'));
  perform public.ingest_full_sweep();
  if public.ingest_full_busy() then
    return null;
  end if;

  select * into v_pass from public.ingest_full_passes where status <> 'closed' order by started_at desc limit 1;

  if found and v_pass.status = 'boards' then
    select coalesce(array_agg(q.seq order by q.seq), '{}') into v_seqs
    from (
      select g.seq,
        sum(g.cost_ms) over (order by g.seq rows unbounded preceding) as used,
        sum(g.wall_ms) over (order by g.seq rows unbounded preceding) as wall,
        sum(g.kb) over (order by g.seq rows unbounded preceding) as kb,
        row_number() over (order by g.seq) as n
      from public.ingest_full_groups g
      where g.pass_id = v_pass.id and g.status = 'queued'
    ) q
    where (q.n = 1 and p_fresh) or (q.used <= p_budget_ms and q.wall <= p_wall_ms and q.kb <= p_max_kb);
    if cardinality(v_seqs) = 0 then
      return null;
    end if;

    insert into public.ingest_runs (stats)
    values (jsonb_build_object('mode', 'full-step', 'lane', 'full', 'step', 'boards', 'pass', v_pass.id) || v_lease)
    returning id into v_run;

    with claimed as (
      update public.ingest_full_groups g set status = 'claimed', run_id = v_run
      where g.pass_id = v_pass.id and g.seq = any (v_seqs)
      returning g.seq, g.cost_ms, g.boards, g.records
    )
    select jsonb_agg(jsonb_build_object('seq', c.seq, 'cost_ms', c.cost_ms, 'boards', c.boards, 'records', c.records)
      order by c.seq)
    into v_groups from claimed c;

    return jsonb_build_object('step', 'boards', 'pass', v_pass.id, 'run_id', v_run,
      'pass_started_at', v_pass.started_at, 'groups', coalesce(v_groups, '[]'));
  end if;

  if found or not p_fresh
     or exists (select 1 from public.ingest_full_passes where started_at >= date_trunc('hour', now())) then
    return null;
  end if;

  insert into public.ingest_full_passes default values returning * into v_pass;
  insert into public.ingest_runs (stats)
  values (jsonb_build_object('mode', 'full-step', 'lane', 'full', 'step', 'lists', 'pass', v_pass.id) || v_lease)
  returning id into v_run;

  return jsonb_build_object('step', 'lists', 'pass', v_pass.id, 'run_id', v_run,
    'pass_started_at', v_pass.started_at,
    'sizes', coalesce((select jsonb_object_agg(s.board, s.kb) from public.ingest_board_sizes s), '{}'),
    'links', coalesce((
      select jsonb_object_agg(l.url, l.resolved) from public.ingest_short_links l
      where l.resolved_at > now() - interval '7 days'), '{}'));
end;
$$;

-- Keep a step's run row as the step wrote it, but never lose what identifies its pass and step.
create function public.ingest_full_finish(
  p_run uuid, p_status text, p_inserted integer, p_updated integer, p_deactivated integer, p_stats jsonb
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  update public.ingest_runs r
  set finished_at = now(), status = p_status, inserted = p_inserted, updated = p_updated,
      deactivated = p_deactivated,
      stats = coalesce(p_stats, '{}') || jsonb_build_object(
        'mode', r.stats->'mode', 'lane', r.stats->'lane', 'step', r.stats->'step', 'pass', r.stats->'pass')
  where r.id = p_run and r.status = 'running'
  returning r.stats;
$$;

-- The lists step's result, written with its run in one transaction: what loaded, what the lists closed,
-- the board groups, and newly resolved short links.
create function public.ingest_full_stage(
  p_run uuid, p_status text, p_stats jsonb, p_lists_ok text[], p_closed_keys text[], p_groups jsonb,
  p_links jsonb default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stats jsonb;
begin
  v_stats := public.ingest_full_finish(p_run, p_status, 0, 0, 0, p_stats);
  if v_stats is null or v_stats->>'step' <> 'lists' then
    raise exception 'ingest run % is not a running lists step', p_run;
  end if;

  update public.ingest_full_passes
  set status = 'boards', lists_ok = coalesce(p_lists_ok, '{}'), closed_keys = coalesce(p_closed_keys, '{}')
  where id = (v_stats->>'pass')::uuid and status = 'lists';
  if not found then
    raise exception 'ingest pass % is not waiting for its lists', v_stats->>'pass';
  end if;

  insert into public.ingest_full_groups (pass_id, seq, cost_ms, wall_ms, kb, boards, records)
  select (v_stats->>'pass')::uuid, (g->>'seq')::integer, (g->>'cost_ms')::integer, (g->>'wall_ms')::integer,
    coalesce((g->>'kb')::integer, 0), coalesce(g->'boards', '[]'), coalesce(g->'records', '[]')
  from jsonb_array_elements(coalesce(p_groups, '[]')) g;

  insert into public.ingest_short_links as l (url, resolved)
  select e.key, e.value from jsonb_each_text(coalesce(p_links, '{}')) e
  on conflict (url) do update set resolved = excluded.resolved, resolved_at = now();
end;
$$;

-- A board step's result, written with its run in one transaction: its groups are done (their records
-- are no longer needed) and each board's measured size (KB) sizes the next pass.
create function public.ingest_full_done(
  p_run uuid, p_status text, p_inserted integer, p_updated integer, p_deactivated integer, p_stats jsonb,
  p_sizes jsonb default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stats jsonb;
begin
  v_stats := public.ingest_full_finish(p_run, p_status, p_inserted, p_updated, p_deactivated, p_stats);
  if v_stats is null or v_stats->>'step' <> 'boards' then
    raise exception 'ingest run % is not a running boards step', p_run;
  end if;
  update public.ingest_full_groups set status = 'done', records = '[]'
  where run_id = p_run and status = 'claimed';
  insert into public.ingest_board_sizes as s (board, kb)
  select e.key, e.value::integer from jsonb_each_text(coalesce(p_sizes, '{}')) e
  on conflict (board) do update set kb = excluded.kb, measured_at = now();
end;
$$;

-- Hold the Workday lease without claiming tenants, so a board step can fetch a few Workday descriptions
-- without running beside a Workday sweep (Workday rate-limits every caller from one address together).
-- Released with ingest_workday_release(). True when taken.
create function public.ingest_workday_lease_take(p_lease_s integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ingest_workday_lease set held_until = now() + make_interval(secs => p_lease_s)
  where id and held_until <= now();
  return found;
end;
$$;

-- Which of these postings already have a description, so a board step skips fetching theirs without
-- reading every described posting (ingest_described_keys) on each step.
create function public.ingest_described_among(p_keys text[])
returns table (key text)
language sql
stable
security definer
set search_path = ''
as $$
  select job_url_canonical from public.jobs
  where job_url_canonical = any (p_keys) and is_active and description_md is not null;
$$;

-- For the cron job: housekeeping, then whether a step is ready to run.
create function public.ingest_full_tick()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('ingest_full'));
  perform public.ingest_full_sweep();
  return not public.ingest_full_busy() and (
    exists (
      select 1 from public.ingest_full_passes p join public.ingest_full_groups g on g.pass_id = p.id
      where p.status = 'boards' and g.status = 'queued')
    or (
      not exists (select 1 from public.ingest_full_passes where status <> 'closed')
      and not exists (select 1 from public.ingest_full_passes where started_at >= date_trunc('hour', now()))));
end;
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.ingest_full_next(integer, integer, integer, boolean, integer)',
    'public.ingest_full_stage(uuid, text, jsonb, text[], text[], jsonb, jsonb)',
    'public.ingest_full_done(uuid, text, integer, integer, integer, jsonb, jsonb)',
    'public.ingest_workday_lease_take(integer)',
    'public.ingest_described_among(text[])'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
  foreach fn in array array[
    'public.ingest_full_close(uuid)',
    'public.ingest_full_sweep()',
    'public.ingest_full_busy()',
    'public.ingest_full_finish(uuid, text, integer, integer, integer, jsonb)',
    'public.ingest_full_tick()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', fn);
  end loop;
end;
$$;

-- Stop dispatching the GitHub workflow every hour; the Edge Function runs the pass from now on. The
-- workflow keeps its manual run.
select cron.unschedule(jobname) from cron.job where jobname = 'ingest-jobs';

select cron.schedule('ingest-full', '* * * * *', $job$
  select net.http_post(
    url := replace(u.decrypted_secret, '/ingest-fast', '/ingest-full'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  )
  from vault.decrypted_secrets u, vault.decrypted_secrets s
  where u.name = 'ingest_fast_url' and s.name = 'ingest_cron_secret' and public.ingest_full_tick()
$job$);
