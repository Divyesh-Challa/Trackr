-- One Workday caller at a time. Workday rate-limits every tenant together by the caller's address, and
-- every Edge Function call leaves from the same network, so tier calls running side by side got HTTP 429
-- and ran past the wall-clock limit. Now a cron job calls every minute; the call takes a lease (a busy
-- lease means the previous call is still sweeping, so this one does nothing), claims the tenants most
-- overdue for their tier's period, sweeps them, and releases the lease.

create table public.ingest_workday_lease (
  id boolean primary key default true check (id),
  held_until timestamptz not null default '-infinity'
);
insert into public.ingest_workday_lease default values;

-- Each tenant's last claim, and how many sweeps it has had (its keyword rotation).
create table public.ingest_workday_tenants (
  slug text primary key,
  last_swept_at timestamptz not null,
  sweeps integer not null default 1
);

-- Every claim, for the tier health view. Pruned after 30 days.
create table public.ingest_workday_sweeps (
  id bigint generated always as identity primary key,
  slug text not null,
  tier text not null,
  period_min integer not null check (period_min > 0),
  swept_at timestamptz not null default now()
);
create index ingest_workday_sweeps_at_idx on public.ingest_workday_sweeps (swept_at);
create index ingest_workday_sweeps_slug_idx on public.ingest_workday_sweeps (slug, swept_at);

alter table public.ingest_workday_lease enable row level security;
alter table public.ingest_workday_tenants enable row level security;
alter table public.ingest_workday_sweeps enable row level security;
revoke all on public.ingest_workday_lease, public.ingest_workday_tenants, public.ingest_workday_sweeps
  from public, anon, authenticated;

-- p_tenants: [{slug, tier, period_min}], every tenant the caller knows. Returns the claimed tenants and
-- their sweep number (0 for a first sweep), or nothing when the lease is held or nothing is due. A
-- tenant is due at 90% of its period, so a sweep that started a few seconds late a period ago still runs
-- in this minute. With nothing due the lease is released at once.
create function public.ingest_workday_claim(p_tenants jsonb, p_max integer, p_lease_s integer)
returns table (slug text, sweeps integer)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  update public.ingest_workday_lease set held_until = now() + make_interval(secs => p_lease_s)
  where id and held_until <= now();
  if not found then
    return;
  end if;

  delete from public.ingest_workday_sweeps where swept_at < now() - interval '30 days';

  return query
  with due as (
    select t.slug, t.tier, t.period_min, coalesce(w.sweeps, 0) as sweeps
    from jsonb_to_recordset(p_tenants) as t (slug text, tier text, period_min integer)
    left join public.ingest_workday_tenants w on w.slug = t.slug
    where t.period_min > 0
      and (w.last_swept_at is null or now() - w.last_swept_at >= make_interval(secs => t.period_min * 60 * 0.9))
    order by extract(epoch from now() - coalesce(w.last_swept_at, '2000-01-01')) / (t.period_min * 60) desc, t.slug
    limit p_max
  ),
  stamped as (
    insert into public.ingest_workday_tenants as w (slug, last_swept_at)
    select d.slug, now() from due d
    on conflict on constraint ingest_workday_tenants_pkey do update set last_swept_at = now(), sweeps = w.sweeps + 1
  ),
  logged as (
    insert into public.ingest_workday_sweeps (slug, tier, period_min) select d.slug, d.tier, d.period_min from due d
  )
  select d.slug, d.sweeps from due d order by d.slug;

  if not found then
    update public.ingest_workday_lease set held_until = now() where id;
  end if;
end;
$$;

create function public.ingest_workday_release()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.ingest_workday_lease set held_until = now() where id;
$$;

-- Per tier and UTC day: how often each tenant was actually swept against its period. `late` counts
-- sweeps that came more than 1.5 periods after the tenant's previous one.
create view public.ingest_workday_tiers with (security_invoker = true) as
with gaps as (
  select tier, period_min, swept_at,
    extract(epoch from swept_at - lag(swept_at) over (partition by slug order by swept_at)) / 60 as gap_min
  from public.ingest_workday_sweeps
)
select
  tier,
  (swept_at at time zone 'UTC')::date as day,
  max(period_min) as period_min,
  count(*) as sweeps,
  round((percentile_cont(0.5) within group (order by gap_min))::numeric, 1) as median_gap_min,
  round((percentile_cont(0.95) within group (order by gap_min))::numeric, 1) as p95_gap_min,
  round(max(gap_min)::numeric, 1) as max_gap_min,
  count(*) filter (where gap_min > period_min * 1.5) as late
from gaps
group by 1, 2
order by 1, 2;

revoke all on public.ingest_workday_tiers from public, anon, authenticated;
grant select on public.ingest_workday_tiers to service_role;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.ingest_workday_claim(jsonb, integer, integer)',
    'public.ingest_workday_release()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to trackr_ingest, service_role', fn);
  end loop;
end;
$$;

-- Replace the per-tier shard jobs with one job a minute. It overlaps the boards lane's shards, which
-- never call Workday.
select cron.unschedule(jobname) from cron.job where jobname like 'ingest-shadow-workday-%';
select cron.schedule('ingest-shadow-workday', '* * * * *', $job$
  select net.http_post(
    url := u.decrypted_secret,
    headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Content-Type', 'application/json'),
    body := jsonb_build_object('lane', 'workday'),
    timeout_milliseconds := 10000
  )
  from vault.decrypted_secrets u, vault.decrypted_secrets s
  where u.name = 'ingest_fast_url' and s.name = 'ingest_cron_secret'
$job$);
