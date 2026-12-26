-- The morning email also follows the fields and terms a student saved in their feed defaults
-- (profiles.feed_defaults is a query string such as "discipline=software%2Cdata&term=S2027"), the way the
-- feed does: a posting must overlap the chosen fields and the chosen terms when those are set.
-- Same body as 20261205030000_digest.sql apart from the two new conditions.
create or replace function public.digest_batch()
returns table (user_id uuid, email text, full_name text, jobs jsonb)
language sql
security definer
set search_path = ''
as $$
  with picks as (
    select p.id, u.email::text as email, p.full_name,
           jsonb_agg(jsonb_build_object('id', j.id, 'title', j.title, 'company', j.company_name,
                       'place', case when j.work_model = 'remote' then 'Remote' else coalesce(j.city, j.province, 'Canada') end)
                     order by j.first_seen_at desc) filter (where j.rn <= 5) as jobs
    from public.profiles p
    join auth.users u on u.id = p.id and u.email_confirmed_at is not null
    cross join lateral (
      select string_to_array(replace(substring(p.feed_defaults from '(?:^|&)discipline=([^&]*)'), '%2C', ','), ',') as fields,
             string_to_array(upper(replace(substring(p.feed_defaults from '(?:^|&)term=([^&]*)'), '%2C', ',')), ',') as terms
    ) f
    cross join lateral (
      select j.*, row_number() over (order by j.first_seen_at desc) as rn
      from public.jobs j
      where j.is_active
        and j.first_seen_at > greatest(coalesce(p.digest_sent_at, now() - interval '1 day'), now() - interval '3 days')
        and (cardinality(p.target_provinces) = 0 or j.province = any (p.target_provinces) or j.work_model = 'remote')
        and (cardinality(p.target_roles) = 0 or exists (
          select 1 from unnest(p.target_roles) r
          where length(trim(r)) > 1 and (j.title ilike '%' || trim(r) || '%' or lower(trim(r)) = any (j.disciplines))
        ))
        and (f.fields is null or j.disciplines && f.fields)
        and (f.terms is null or j.terms && f.terms)
        and not exists (select 1 from public.applications a where a.user_id = p.id and a.job_id = j.id)
        and not exists (select 1 from public.job_hides h where h.user_id = p.id and h.job_id = j.id)
    ) j
    where p.digest_opt_in
      and (p.digest_sent_at is null or p.digest_sent_at < now() - interval '20 hours')
    group by p.id, u.email, p.full_name
  ),
  claimed as (
    update public.profiles p set digest_sent_at = now()
    from picks where p.id = picks.id
    returning p.id
  )
  select picks.id, picks.email, picks.full_name, picks.jobs from picks join claimed on claimed.id = picks.id;
$$;
