-- Fast lane: every 5 minutes the ingest re-checks known company boards and inserts only new postings
-- (`python -m ingest --fast`) for companies that have had a Canadian posting here. The hourly full run
-- still owns every other board, updates, list sources and closures.

-- When an aggregator list (simplify, the GitHub lists) first showed a posting. Compared with
-- first_seen_at it tells us how far ahead of the lists Trackr was.
alter table public.jobs add column list_seen_at timestamptz;

-- Every posting already stored, so the fast run only inserts brand-new ones, watches the board of every
-- company that has ever had a Canadian posting here, and skips reposts of a role it already shows.
create function public.ingest_known_postings()
returns table (key text, job_url text, company_name text, title text, city text, province text, is_active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select job_url_canonical, job_url, company_name, title, city, province, is_active from public.jobs;
$$;

-- Same as before, plus `list_seen`: true when an aggregator list carried the posting this run.
create or replace function public.ingest_upsert_jobs(p_jobs jsonb)
returns table (inserted integer, updated integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted integer;
  v_total integer;
begin
  with incoming as (
    select * from jsonb_to_recordset(p_jobs) as j (
      source text, source_id text, company_name text, company_domain text, company_size text,
      title text, locations text[], city text, province text,
      work_model public.work_model, job_type public.job_type,
      term text, terms text[], disciplines text[],
      job_url text, job_url_canonical text, description_md text,
      salary_min integer, salary_max integer, salary_currency text, salary_period text,
      salary_source text, posted_at timestamptz, deadline_at timestamptz,
      citizenship_required boolean, clearance_required boolean, min_gpa numeric,
      list_seen boolean
    )
  ),
  upserted as (
    insert into public.jobs as t (
      source, source_id, company_name, company_domain, company_size, title, locations,
      city, province, work_model, job_type, term, terms, disciplines, job_url,
      job_url_canonical, description_md, salary_min, salary_max, salary_currency,
      salary_period, salary_source, posted_at, deadline_at,
      citizenship_required, clearance_required, min_gpa, is_repost,
      last_seen_at, missed_runs, is_active, list_seen_at
    )
    select
      i.source, i.source_id, i.company_name, i.company_domain, i.company_size, i.title,
      coalesce(i.locations, '{}'), i.city, i.province, i.work_model, i.job_type, i.term,
      coalesce(i.terms, '{}'), coalesce(i.disciplines, '{}'), i.job_url, i.job_url_canonical,
      i.description_md, i.salary_min, i.salary_max, coalesce(i.salary_currency, 'CAD'),
      i.salary_period, i.salary_source, i.posted_at, i.deadline_at,
      coalesce(i.citizenship_required, false), coalesce(i.clearance_required, false), i.min_gpa,
      exists (
        select 1 from public.jobs o
        where lower(o.company_name) = lower(i.company_name) and lower(o.title) = lower(i.title)
          and o.job_url_canonical <> i.job_url_canonical and o.first_seen_at < now() - interval '7 days'
      ),
      now(), 0, true,
      case when i.list_seen then now() end
    from incoming i
    on conflict (job_url_canonical) do update set
      source = excluded.source,
      source_id = excluded.source_id,
      company_name = excluded.company_name,
      company_domain = coalesce(excluded.company_domain, t.company_domain),
      company_size = excluded.company_size,  -- recomputed every run; a stale estimate must clear
      title = excluded.title,
      locations = excluded.locations,
      city = excluded.city,
      province = excluded.province,
      work_model = coalesce(excluded.work_model, t.work_model),
      job_type = coalesce(excluded.job_type, t.job_type),
      term = coalesce(excluded.term, t.term),
      terms = case when cardinality(excluded.terms) > 0 then excluded.terms else t.terms end,
      disciplines = excluded.disciplines,
      job_url = excluded.job_url,
      description_md = coalesce(excluded.description_md, t.description_md),
      salary_min = case when excluded.salary_source = 'posted' then excluded.salary_min else t.salary_min end,
      salary_max = case when excluded.salary_source = 'posted' then excluded.salary_max else t.salary_max end,
      salary_currency = case when excluded.salary_source = 'posted' then excluded.salary_currency else t.salary_currency end,
      salary_period = case when excluded.salary_source = 'posted' then excluded.salary_period else t.salary_period end,
      salary_source = coalesce(excluded.salary_source, t.salary_source),
      posted_at = coalesce(t.posted_at, excluded.posted_at),
      deadline_at = coalesce(excluded.deadline_at, t.deadline_at),
      -- Flags follow the description, so only recompute them when this run brought one.
      citizenship_required = case when excluded.description_md is not null then excluded.citizenship_required else t.citizenship_required end,
      clearance_required = case when excluded.description_md is not null then excluded.clearance_required else t.clearance_required end,
      min_gpa = case when excluded.description_md is not null then excluded.min_gpa else t.min_gpa end,
      last_seen_at = now(),
      missed_runs = 0,
      is_active = true,
      list_seen_at = coalesce(t.list_seen_at, excluded.list_seen_at)
    returning (xmax = 0) as was_inserted
  )
  select count(*) filter (where was_inserted), count(*) into v_inserted, v_total from upserted;

  return query select v_inserted, v_total - v_inserted;
end;
$$;

revoke execute on function public.ingest_known_postings() from public, anon, authenticated;
grant execute on function public.ingest_known_postings() to trackr_ingest, service_role;

-- Start the fast run every 5 minutes (the hourly 'ingest-jobs' job keeps doing full runs).
-- workflow_dispatch starts within seconds, unlike GitHub's own schedules.
select cron.schedule('ingest-fast', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://api.github.com/repos/Divyesh-Challa/Trackr/actions/workflows/ingest.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || s.decrypted_secret,
      'Accept', 'application/vnd.github+json',
      'User-Agent', 'trackr-supabase-cron',
      'X-GitHub-Api-Version', '2022-11-28'
    ),
    body := '{"ref":"main","inputs":{"mode":"fast"}}'::jsonb
  )
  from vault.decrypted_secrets s
  where s.name = 'github_ingest_token'
$$);
