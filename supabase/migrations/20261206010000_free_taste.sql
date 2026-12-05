-- A taste of Pro: free accounts get their first 3 matching instant alerts each day (Toronto time);
-- Pro gets every one. alert_sends logs free accounts' sends so the cap holds across runs.
create table public.alert_sends (
  user_id uuid not null references auth.users (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (user_id, job_id)
);
create index alert_sends_job_idx on public.alert_sends (job_id);
alter table public.alert_sends enable row level security;
-- Owners may read their own sends; only the ingest (definer function below) writes.
create policy "alert_sends: owner can read" on public.alert_sends for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.alert_sends from anon, authenticated;
grant select on public.alert_sends to authenticated;

create or replace function public.ingest_claim_alerts()
returns table (endpoint text, p256dh text, auth text, job_id uuid, title text, company_name text, place text)
language sql
security definer
set search_path = ''
as $$
  with claimed as (
    update public.jobs set alerted_at = now()
    where alerted_at is null and is_active and first_seen_at > now() - interval '1 hour'
    returning id, title, company_name, city, province, work_model, disciplines
  ),
  matches as (
    select distinct s.user_id, j.id as job_id
    from claimed j
    join public.push_subscriptions s on true
    join public.profiles p on p.id = s.user_id
    where (cardinality(p.target_provinces) = 0 or j.province = any (p.target_provinces) or j.work_model = 'remote')
      and (cardinality(p.target_roles) = 0 or exists (
        select 1 from unnest(p.target_roles) r
        where length(trim(r)) > 1 and (j.title ilike '%' || trim(r) || '%' or lower(trim(r)) = any (j.disciplines))
      ))
  ),
  ranked as (
    select m.*, public.is_pro(m.user_id) as pro,
      row_number() over (partition by m.user_id order by m.job_id)
        + (select count(*) from public.alert_sends a
           where a.user_id = m.user_id
             and a.sent_at >= date_trunc('day', now() at time zone 'America/Toronto') at time zone 'America/Toronto') as nth_today
    from matches m
  ),
  sendable as (select user_id, job_id, pro from ranked where pro or nth_today <= 3),
  logged as (
    insert into public.alert_sends (user_id, job_id) select user_id, job_id from sendable where not pro
  ),
  pruned as (delete from public.alert_sends where sent_at < now() - interval '2 days')
  select s.endpoint, s.p256dh, s.auth, j.id, j.title, j.company_name,
         case when j.work_model = 'remote' then 'Remote' else coalesce(j.city, j.province, 'Canada') end
  from sendable x
  join claimed j on j.id = x.job_id
  join public.push_subscriptions s on s.user_id = x.user_id;
$$;

revoke execute on function public.ingest_claim_alerts() from public, anon, authenticated;
grant execute on function public.ingest_claim_alerts() to trackr_ingest, service_role;
