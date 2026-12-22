-- Monthly reports count a city once, whatever its spelling. Ingest stores the city as the posting
-- wrote it, so Montreal and Montréal (or Quebec City and Québec City) arrive as separate values.
create extension if not exists unaccent with schema extensions;

-- Sums {key, count} city rows whose names differ only in accents or case, and returns the top 10
-- by count. A merged row takes the plain spelling when any posting used it, because that is the
-- name the /internships pages use (Montreal); otherwise its most common spelling.
-- The two-argument unaccent names its dictionary: the one-argument form looks it up on the
-- search path, which is empty here.
create function public.merge_city_spellings(items jsonb)
returns jsonb
language sql stable set search_path = ''
as $$
  with places as (
    select
      (array_agg(i.key order by i.key = extensions.unaccent('extensions.unaccent'::regdictionary, i.key) desc, i.count desc, i.key))[1] as key,
      sum(i.count)::bigint as n
    from jsonb_to_recordset(items) as i(key text, count bigint)
    group by lower(extensions.unaccent('extensions.unaccent'::regdictionary, i.key))
  )
  select coalesce(jsonb_agg(jsonb_build_object('key', key, 'count', n) order by n desc, key) filter (where rn <= 10), '[]')
  from (select *, row_number() over (order by n desc, key) as rn from places) p;
$$;
revoke execute on function public.merge_city_spellings(jsonb) from public, anon, authenticated;

-- Counts postings first seen in the month (reposts excluded). Does nothing for a month that isn't over
-- or was already built, so published numbers never change.
create or replace function public.build_monthly_report(p_month date)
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
  cities as (
    select coalesce(jsonb_agg(jsonb_build_object('key', city, 'count', n)), '[]') as items
    from (select city, count(*) as n from j where city is not null group by city) c
  ),
  ranked as (
    select 'discipline' as kind, d as key, count(*) as n from j, unnest(j.disciplines) d group by d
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
    'by_city', (select public.merge_city_spellings(items) from cities),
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

-- Reports built before this migration (November 2026 listed Montreal 51 and Montréal 11) get their
-- frozen city rows merged the same way. Counts are only summed, never recounted from jobs, so every
-- other figure stays as published.
update public.monthly_reports
set figures = jsonb_set(figures, '{by_city}', public.merge_city_spellings(figures->'by_city'));
