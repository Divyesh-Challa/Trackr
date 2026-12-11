-- Re-key stored postings to the posting-id keys added for SuccessFactors, Phenom and Workday's myworkdaysite.com host
-- (ingest/normalize.py, normalize.ts), so the next ingest updates these rows instead of inserting duplicates.
-- Hosted had 3 such rows on 2026-12-10 and none of the new keys existed yet; the not-exists guard keeps it safe anyway.
with parsed as (
  select id, job_url_canonical,
         lower(regexp_replace(substring(job_url from '^[a-zA-Z]+://([^/?#:]+)'), '^www\.', '')) as host,
         regexp_replace(substring(job_url from '^[a-zA-Z]+://[^/?#]*([^?#]*)'), '/+$', '') as path
  from public.jobs
),
keys as (
  select id, job_url_canonical, case
    when host in ('jobs.scotiabank.com','jobs.rogers.com','careers.bankofcanada.ca','jobs.hydroone.com','jobs.opg.com')
      then 'successfactors:' || host || ':' || substring(path from '^(?:/[A-Za-z0-9_-]+)?/job/[^/]+/([0-9]{6,})$')
    when host in ('jobs.bell.ca','careers.opentext.com','careers.aircanada.com')
      then 'phenom:' || host || ':' || upper(substring(path from '^/[a-z]{2}/[a-z]{2}/job/([A-Za-z0-9]+)(?:/[^/]*)?$'))
    when host like '%myworkdaysite.com'
      then 'workday:' || lower(substring(path from '^/(?:[a-z]{2}-[A-Z]{2}/)?recruiting/([^/]+)/[^/]+/job/.*_[A-Za-z0-9-]+$'))
        || ':' || lower(substring(path from '^/(?:[a-z]{2}-[A-Z]{2}/)?recruiting/[^/]+/[^/]+/job/.*_([A-Za-z0-9-]+)$'))
  end as new_key
  from parsed
)
update public.jobs j set job_url_canonical = k.new_key
from keys k
where j.id = k.id and k.new_key is not null and j.job_url_canonical is distinct from k.new_key
  and not exists (select 1 from public.jobs d where d.job_url_canonical = k.new_key);
