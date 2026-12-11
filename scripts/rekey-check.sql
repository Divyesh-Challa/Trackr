-- Read-only. Run on the hosted DB before merging the SuccessFactors / Phenom key rules (PR #133).
--
-- For each host that now gets a posting-id key (ingest/normalize.py SUCCESSFACTORS_HOSTS and
-- PHENOM_HOSTS, kept in step with supabase/functions/_shared/ingest/normalize.ts), counts the
-- stored rows whose current job_url_canonical differs from the key the new rule gives, then lists
-- up to 20 examples. A non-zero count means those rows would be re-keyed on the next ingest, so a
-- re-key migration is needed first. Rows whose URL does not match the rule's shape keep their old
-- key and are not counted. Nothing is written.

with hosts(host, kind) as (
  values
    ('jobs.scotiabank.com', 'successfactors'), ('jobs.rogers.com', 'successfactors'),
    ('careers.bankofcanada.ca', 'successfactors'), ('jobs.hydroone.com', 'successfactors'),
    ('jobs.opg.com', 'successfactors'),
    ('jobs.bell.ca', 'phenom'), ('careers.opentext.com', 'phenom'), ('careers.aircanada.com', 'phenom')
),
parsed as (
  select j.id, j.job_url, j.job_url_canonical, h.host, h.kind,
         regexp_replace(substring(j.job_url from '^[a-zA-Z]+://[^/?#]*([^?#]*)'), '/+$', '') as path
  from public.jobs j
  join hosts h
    on lower(regexp_replace(substring(j.job_url from '^[a-zA-Z]+://([^/?#:]+)'), '^www\.', '')) = h.host
),
new_keys as (
  select *,
    case kind
      when 'successfactors' then
        'successfactors:' || host || ':' || substring(path from '^(?:/[A-Za-z0-9_-]+)?/job/[^/]+/([0-9]{6,})$')
      else
        'phenom:' || host || ':' || upper(substring(path from '^/[a-z]{2}/[a-z]{2}/job/([A-Za-z0-9]+)(?:/[^/]*)?$'))
    end as new_key
  from parsed
),
changed as (
  select id, host, job_url, job_url_canonical as current_key, new_key
  from new_keys
  where new_key is not null and job_url_canonical is distinct from new_key
)
-- One row per host: how many rows would be re-keyed, and up to 20 examples of them.
select host, count(*) as rows_to_rekey,
       (array_agg(jsonb_build_object('id', id, 'job_url', job_url, 'current_key', current_key, 'new_key', new_key)
                  order by id))[1:20] as examples
from changed
group by host
order by host;
