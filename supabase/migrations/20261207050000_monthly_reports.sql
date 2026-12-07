-- Monthly hiring reports: figures for one finished month (Toronto time), built once and then frozen.
create table public.monthly_reports (
  month date primary key check (extract(day from month) = 1),
  figures jsonb not null,
  built_at timestamptz not null default now()
);
alter table public.monthly_reports enable row level security;
create policy "monthly_reports: anyone can read" on public.monthly_reports for select to anon, authenticated using (true);

-- Counts postings first seen in the month (reposts excluded). Does nothing for a month that isn't over
-- or was already built, so published numbers never change.
create function public.build_monthly_report(p_month date)
returns void
language sql security definer set search_path = ''
as $$
  with b as (select date_trunc('month', p_month)::date as m),
  j as (
    select x.* from public.jobs x, b
    where not coalesce(x.is_repost, false)
      and (x.first_seen_at at time zone 'America/Toronto') >= b.m
      and (x.first_seen_at at time zone 'America/Toronto') < b.m + interval '1 month'
  ),
  watched as (select company_name, min(first_seen_at) as since from public.jobs group by company_name),
  speed as (
    select extract(epoch from j.first_seen_at - j.posted_at) / 60 as mins
    from j join watched w using (company_name)
    where j.source in ('greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'recruitee')
      and j.posted_at > w.since and j.first_seen_at >= j.posted_at
      and (j.posted_at at time zone 'UTC')::time <> '00:00'
  ),
  hourly as (
    select (salary_min + coalesce(salary_max, salary_min)) / 2.0 as mid from j
    where salary_min is not null and salary_period = 'hour'
  ),
  ranked as (
    select 'discipline' as kind, d as key, count(*) as n from j, unnest(j.disciplines) d group by d
    union all select 'city', city, count(*) from j where city is not null group by city
    union all select 'term', t, count(*) from j, unnest(j.terms) t group by t
    union all select 'type', job_type::text, count(*) from j group by job_type
    union all select 'company', company_name, count(*) from j group by company_name
    union all select 'source', source, count(*) from j group by source
  ),
  lists as (
    select kind, jsonb_agg(jsonb_build_object('key', key, 'count', n) order by n desc, key) filter (where rn <= 10) as items
    from (select *, row_number() over (partition by kind order by n desc, key) as rn from ranked) r
    group by kind
  )
  insert into public.monthly_reports (month, figures)
  select b.m, jsonb_build_object(
    'total', (select count(*) from j),
    'companies', (select count(distinct company_name) from j),
    'with_pay', (select count(*) from j where salary_min is not null),
    'median_hourly', (select round(percentile_cont(0.5) within group (order by mid))::integer from hourly),
    'hourly_samples', (select count(*) from hourly),
    'speed_median_min', (select round(percentile_cont(0.5) within group (order by mins))::integer from speed),
    'speed_samples', (select count(*) from speed),
    'by_discipline', coalesce((select items from lists where kind = 'discipline'), '[]'),
    'by_city', coalesce((select items from lists where kind = 'city'), '[]'),
    'by_term', coalesce((select items from lists where kind = 'term'), '[]'),
    'by_type', coalesce((select items from lists where kind = 'type'), '[]'),
    'top_companies', coalesce((select items from lists where kind = 'company'), '[]'),
    'by_source', coalesce((select items from lists where kind = 'source'), '[]')
  )
  from b
  where b.m + interval '1 month' <= (now() at time zone 'America/Toronto')::date
  on conflict (month) do nothing;
$$;
revoke execute on function public.build_monthly_report(date) from public, anon, authenticated;

-- 06:00 UTC on the 1st is 01:00 or 02:00 in Toronto, after the previous month has ended there.
select cron.schedule('monthly-report', '0 6 1 * *', $$
  select public.build_monthly_report(((now() at time zone 'America/Toronto') - interval '1 month')::date)
$$);

select public.build_monthly_report('2026-11-01');
