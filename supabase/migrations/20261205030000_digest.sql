-- Daily email digest: up to 5 new postings that match the user's target roles and provinces, sent at
-- 9 AM Eastern by app/api/cron/digest. On by default; one click in the email turns it off.

alter table public.profiles
  add column digest_opt_in boolean not null default true,
  add column digest_sent_at timestamptz;

-- Claims today's digest for every opted-in user with a confirmed email and at least one new match since
-- their last digest (at most 3 days back), skipping jobs they track or hid. Returns one row per user.
create function public.digest_batch()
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
      select j.*, row_number() over (order by j.first_seen_at desc) as rn
      from public.jobs j
      where j.is_active
        and j.first_seen_at > greatest(coalesce(p.digest_sent_at, now() - interval '1 day'), now() - interval '3 days')
        and (cardinality(p.target_provinces) = 0 or j.province = any (p.target_provinces) or j.work_model = 'remote')
        and (cardinality(p.target_roles) = 0 or exists (
          select 1 from unnest(p.target_roles) r
          where length(trim(r)) > 1 and (j.title ilike '%' || trim(r) || '%' or lower(trim(r)) = any (j.disciplines))
        ))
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

-- The unsubscribe link (verified by the app with an HMAC) turns the digest off.
create function public.digest_unsubscribe(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set digest_opt_in = false where id = p_user;
$$;

revoke execute on function public.digest_batch() from public, anon, authenticated;
revoke execute on function public.digest_unsubscribe(uuid) from public, anon, authenticated;
grant execute on function public.digest_batch() to service_role;
grant execute on function public.digest_unsubscribe(uuid) to service_role;

-- 14:00 UTC = 9 AM EST (10 AM during daylight time). Inert until the vault has `digest_url`
-- (https://<domain>/api/cron/digest) and `cron_secret` (the same value as the app's CRON_SECRET).
select cron.schedule('daily-digest', '0 14 * * *', $$
  select net.http_post(
    url := u.decrypted_secret,
    headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
  from vault.decrypted_secrets u, vault.decrypted_secrets s
  where u.name = 'digest_url' and s.name = 'cron_secret'
$$);
