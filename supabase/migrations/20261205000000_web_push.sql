-- Instant alerts (Pro): browsers subscribe to Web Push, and the ingest sends a notification for each new
-- posting that matches the user's target roles and provinces, once per posting.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy "push_subscriptions: owner can read" on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "push_subscriptions: owner can insert" on public.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "push_subscriptions: owner can delete" on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, delete on public.push_subscriptions to authenticated;

-- Set when a posting's alerts were sent, so overlapping fast and hourly runs never alert twice.
alter table public.jobs add column alerted_at timestamptz;

-- Claims every active posting first seen in the last hour that hasn't alerted yet, and returns one row
-- per (Pro subscriber device, matching posting). A user's empty target list matches everything.
create function public.ingest_claim_alerts()
returns table (endpoint text, p256dh text, auth text, job_id uuid, title text, company_name text, place text)
language sql
security definer
set search_path = ''
as $$
  with claimed as (
    update public.jobs set alerted_at = now()
    where alerted_at is null and is_active and first_seen_at > now() - interval '1 hour'
    returning id, title, company_name, city, province, work_model, disciplines
  )
  select s.endpoint, s.p256dh, s.auth, j.id, j.title, j.company_name,
         case when j.work_model = 'remote' then 'Remote' else coalesce(j.city, j.province, 'Canada') end
  from claimed j
  join public.push_subscriptions s on true
  join public.profiles p on p.id = s.user_id
  where public.is_pro(s.user_id)
    and (cardinality(p.target_provinces) = 0 or j.province = any (p.target_provinces) or j.work_model = 'remote')
    and (cardinality(p.target_roles) = 0 or exists (
      select 1 from unnest(p.target_roles) r
      where length(trim(r)) > 1 and (j.title ilike '%' || trim(r) || '%' or lower(trim(r)) = any (j.disciplines))
    ));
$$;

-- The push service said this subscription is gone (404/410).
create function public.ingest_drop_push(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint;
$$;

revoke execute on function public.ingest_claim_alerts() from public, anon, authenticated;
revoke execute on function public.ingest_drop_push(text) from public, anon, authenticated;
grant execute on function public.ingest_claim_alerts() to trackr_ingest, service_role;
grant execute on function public.ingest_drop_push(text) to trackr_ingest, service_role;
