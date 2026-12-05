-- Speed proof: feed_pulse also reports the median minutes from a posting going live on a company's own
-- board to Trackr first seeing it, over the last 14 days. Only postings that went live after we were
-- already watching that company count, so first-time backfills of a board don't flatter or skew it.
-- Date-only timestamps (midnight UTC) are left out because they can't be measured in minutes.
drop function public.feed_pulse();

create function public.feed_pulse()
returns table (last_refresh timestamptz, new_today integer, trackers_week integer,
               speed_median_min integer, speed_samples integer)
language sql
stable
security definer
set search_path = ''
as $$
  with watched as (
    select lower(company_name) as company, min(first_seen_at) as since from public.jobs group by 1
  ),
  lags as (
    select extract(epoch from j.first_seen_at - j.posted_at) / 60 as mins
    from public.jobs j
    join watched w on w.company = lower(j.company_name)
    where j.first_seen_at > now() - interval '14 days'
      and j.source in ('greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'recruitee')
      and j.posted_at > w.since
      and j.first_seen_at >= j.posted_at
      and (j.posted_at at time zone 'UTC')::time <> '00:00'
  )
  select
    (select max(finished_at) from public.ingest_runs where status in ('succeeded', 'partial')),
    (select count(*)::integer from public.jobs where is_active and first_seen_at > now() - interval '24 hours'),
    (select count(distinct user_id)::integer from public.applications
      where job_id is not null and created_at > now() - interval '7 days'),
    (select round(percentile_cont(0.5) within group (order by mins))::integer from lags),
    (select count(*)::integer from lags);
$$;

revoke execute on function public.feed_pulse() from public;
grant execute on function public.feed_pulse() to anon, authenticated;
