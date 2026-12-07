-- Company pages: one slug per company name (case and punctuation folded), with index, profile and
-- "hiring now" functions over public jobs. Closed postings stay in jobs, so they give hiring history.
create function public.company_slug(name text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$ select nullif(trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')), '') $$;

create index jobs_company_slug_idx on public.jobs (public.company_slug(company_name));

-- Every company with a posting, most open roles first.
create function public.company_index()
returns table (slug text, name text, domain text, open_count integer, total_count integer, last_seen timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select public.company_slug(company_name),
         mode() within group (order by company_name),
         max(company_domain),
         (count(*) filter (where is_active))::integer,
         count(*)::integer,
         max(first_seen_at)
  from public.jobs
  where public.company_slug(company_name) is not null
  group by 1
  order by 4 desc, 2;
$$;

-- One company's facts. Speed uses feed_pulse's rules (company boards, posted after we started watching,
-- not date-only), over 90 days so smaller companies get samples.
create function public.company_profile(p_slug text)
returns table (slug text, name text, names text[], domain text, size text, open_count integer, total_count integer,
               first_seen timestamptz, monthly jsonb, median_days_open integer, speed_median_min integer, speed_samples integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with c as (
    select * from public.jobs where public.company_slug(company_name) = p_slug
  ),
  since as (select min(first_seen_at) as at from c),
  months as (
    select to_char(m, 'YYYY-MM') as month,
           (select count(*) from c where date_trunc('month', c.first_seen_at) = m)::integer as count
    from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m
  ),
  lags as (
    select extract(epoch from c.first_seen_at - c.posted_at) / 60 as mins
    from c, since
    where c.first_seen_at > now() - interval '90 days'
      and c.source in ('greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'recruitee')
      and c.posted_at > since.at
      and c.first_seen_at >= c.posted_at
      and (c.posted_at at time zone 'UTC')::time <> '00:00'
  )
  select p_slug,
         mode() within group (order by c.company_name),
         array_agg(distinct c.company_name),
         max(c.company_domain),
         mode() within group (order by c.company_size),
         (count(*) filter (where c.is_active))::integer,
         count(*)::integer,
         min(c.first_seen_at),
         (select jsonb_agg(jsonb_build_object('month', month, 'count', count) order by month) from months),
         (select round(percentile_cont(0.5) within group (order by extract(epoch from j.last_seen_at - j.first_seen_at) / 86400))::integer
            from c j where not j.is_active),
         (select round(percentile_cont(0.5) within group (order by mins))::integer from lags),
         (select count(*)::integer from lags)
  from c
  having count(*) > 0;
$$;

-- Companies with the most new postings this week.
create function public.hiring_now(p_limit integer default 12)
returns table (slug text, name text, domain text, new_week integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select public.company_slug(company_name), mode() within group (order by company_name), max(company_domain), count(*)::integer
  from public.jobs
  where is_active and first_seen_at > now() - interval '7 days' and public.company_slug(company_name) is not null
  group by 1
  order by 4 desc, 2
  limit least(greatest(p_limit, 1), 50);
$$;

grant execute on function public.company_slug(text), public.company_index(), public.company_profile(text), public.hiring_now(integer)
  to anon, authenticated;
