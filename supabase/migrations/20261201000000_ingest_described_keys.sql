-- Lets the ingest skip re-fetching descriptions it already stored (ingest/enrich.py).
create function public.ingest_described_keys()
returns table (key text)
language sql
stable
security definer
set search_path = ''
as $$
  select job_url_canonical from public.jobs where is_active and description_md is not null;
$$;

revoke execute on function public.ingest_described_keys() from public, anon, authenticated;
grant execute on function public.ingest_described_keys() to trackr_ingest, service_role;
