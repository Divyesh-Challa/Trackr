-- The Workday queue on hosted: an Edge Function worker lives at most 150 s and serves later calls too,
-- so calls sharing workers with the boards lane were killed mid-sweep. Workday now has its own function
-- (ingest-workday), called every 30 seconds, and each call claims tenants by request cost (hot tenants
-- run one search a sweep, others two) to fit the time its worker has left, instead of a fixed count.

drop function public.ingest_workday_claim(jsonb, integer, integer);

-- p_tenants: [{slug, tier, period_min, cost}], every tenant the caller knows. Claims the most overdue due
-- tenants, in order, while their summed cost fits p_budget. Returns them and their sweep number (0 for a
-- first sweep), or nothing when the lease is held or nothing is due. A tenant is due at 90% of its period,
-- so a sweep that started a few seconds late a period ago still runs now. With nothing claimed the lease
-- is released at once.
create function public.ingest_workday_claim(p_tenants jsonb, p_budget integer, p_lease_s integer)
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
  with ranked as (
    select t.slug, t.tier, t.period_min, coalesce(w.sweeps, 0) as sweeps,
      sum(greatest(coalesce(t.cost, 1), 1)) over (
        order by extract(epoch from now() - coalesce(w.last_swept_at, '2000-01-01')) / (t.period_min * 60) desc, t.slug
        rows unbounded preceding
      ) as used
    from jsonb_to_recordset(p_tenants) as t (slug text, tier text, period_min integer, cost integer)
    left join public.ingest_workday_tenants w on w.slug = t.slug
    where t.period_min > 0
      and (w.last_swept_at is null or now() - w.last_swept_at >= make_interval(secs => t.period_min * 60 * 0.9))
  ),
  due as (
    select r.slug, r.tier, r.period_min, r.sweeps from ranked r where r.used <= p_budget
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

revoke execute on function public.ingest_workday_claim(jsonb, integer, integer) from public, anon, authenticated;
grant execute on function public.ingest_workday_claim(jsonb, integer, integer) to trackr_ingest, service_role;

-- Every 30 seconds, to the ingest-workday function (the same project URL as ingest-fast).
select cron.unschedule('ingest-shadow-workday');
select cron.schedule('ingest-shadow-workday', '30 seconds', $job$
  select net.http_post(
    url := replace(u.decrypted_secret, '/ingest-fast', '/ingest-workday'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  )
  from vault.decrypted_secrets u, vault.decrypted_secrets s
  where u.name = 'ingest_fast_url' and s.name = 'ingest_cron_secret'
$job$);
