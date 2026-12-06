-- Weighted skill match: a posting's nice-to-have skills count half as much as its required ones,
-- and the feed returns which of the job's skills the viewer's resume shows.

-- Splits a posting into its required and nice-to-have text. Nice-to-haves are the list under a
-- "Preferred qualifications", "Nice to have", "Bonus points", "Assets" or "Ways to stand out"
-- heading (the section ends at the next heading or when its list ends), plus any clause elsewhere
-- that calls itself an asset, a plus, preferred or not required. Everything else is required.
create function public.split_posting(p_md text, out required text, out preferred text)
language plpgsql
immutable
set search_path = ''
as $$
declare
  line text;
  t text;
  clause text;
  is_item boolean;
  in_pref boolean := false;
  seen_item boolean := false;
begin
  required := '';
  preferred := '';
  if p_md is null then
    return;
  end if;
  foreach line in array regexp_split_to_array(p_md, E'\n') loop
    t := btrim(line);
    continue when t = '';
    is_item := t ~ '^([-*•]|\d+[.)])\s';
    -- A heading is a markdown heading, a fully bold line, or a short non-list line ending in a colon.
    if t ~ '^#{1,6}\s' or t ~ '^\*{2,3}[^*].*\*{2,3}:?$' or (length(t) <= 80 and not is_item and t ~ ':\**$') then
      in_pref := t ~* '(nice[- ]to[- ]have|preferred|bonus points|\massets?\M|desired|stand out|good to have|pluses|extra credit)';
      seen_item := false;
      continue;
    end if;
    if in_pref and seen_item and not is_item then
      in_pref := false;
    end if;
    if in_pref then
      seen_item := seen_item or is_item;
      preferred := preferred || t || E'\n';
      continue;
    end if;
    -- Outside a nice-to-have section, only the clauses that say so are nice-to-haves.
    foreach clause in array regexp_split_to_array(t, '(;|[.!?]\s+)') loop
      if clause ~* '\m(is|are|would be|considered)\s+(an?\s+)?((strong|big|definite|huge|great)\s+)?(asset|plus|bonus)\M'
         or clause ~* '(nice[- ]to[- ]have|\mpreferred\M|not required)' then
        preferred := preferred || clause || E'\n';
      else
        required := required || clause || E'\n';
      end if;
    end loop;
  end loop;
end;
$$;

alter table public.jobs add column skills_preferred text[] not null default '{}';

-- skills stays every skill the posting names; skills_preferred is the subset named only as nice-to-haves.
create or replace function public.jobs_set_skills()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.skills := public.extract_skills(new.title || E'\n' || coalesce(new.description_md, ''));
  select array(
    select unnest(public.extract_skills(sp.preferred))
    except
    select unnest(public.extract_skills(new.title || E'\n' || sp.required))
    order by 1
  ) into new.skills_preferred
  from public.split_posting(new.description_md) sp;
  return new;
end;
$$;

update public.jobs j set skills_preferred = (
  select array(
    select unnest(public.extract_skills(sp.preferred))
    except
    select unnest(public.extract_skills(j.title || E'\n' || sp.required))
    order by 1
  )
  from public.split_posting(j.description_md) sp
)
where j.description_md is not null;

-- The feed again, with the weighted score and the skills the viewer has (match_have).
-- Score = (2 × required skills you have + preferred skills you have) / (2 × required + preferred).
drop view public.job_feed;

create view public.job_feed with (security_invoker = true) as
with me as (
  select
    (select public.extract_skills(string_agg(heading || ': ' || content, E'\n'))
       from public.resume_bullets where user_id = (select auth.uid())) as skills,
    p.target_roles, p.target_provinces
  from (select 1) one
  left join public.profiles p on p.id = (select auth.uid())
)
select
  j.*,
  t.trackers_week,
  coalesce(j.posted_at, j.first_seen_at) as posted_sort,
  exists (select 1 from public.job_hides h where h.job_id = j.id and h.user_id = (select auth.uid())) as hidden,
  m.match_percent,
  m.match_have,
  (
    greatest(0, 20 - extract(epoch from now() - coalesce(j.posted_at, j.first_seen_at)) / 86400 * (20.0 / 30))
    + case j.company_size when 'large' then 10 when 'mid' then 5 else 0 end
    + least(15, t.trackers_week * 3)
    + case when j.salary_source = 'posted' then 5 else 0 end
    - case when j.is_repost then 3 else 0 end
    + case when j.province = any(me.target_provinces) or (j.work_model = 'remote' and cardinality(me.target_provinces) > 0) then 8 else 0 end
    + case when exists (
        select 1 from unnest(me.target_roles) r
        where length(trim(r)) > 1 and (j.title ilike '%' || trim(r) || '%' or lower(trim(r)) = any(j.disciplines))
      ) then 8 else 0 end
    + coalesce(m.match_percent, 0) / 10.0
  )::real as rank_score
from public.jobs j
cross join me
cross join lateral (select public.job_trackers_week(j.id) as trackers_week) t
cross join lateral (
  select array(select unnest(j.skills) intersect select unnest(me.skills) order by 1) as have
) h
cross join lateral (
  select
    case when cardinality(j.skills) > 0 and cardinality(me.skills) > 0 then
      (100 * (2 * cardinality(array(select unnest(h.have) except select unnest(j.skills_preferred)))
              + cardinality(array(select unnest(h.have) intersect select unnest(j.skills_preferred))))
       / (2 * cardinality(j.skills) - cardinality(j.skills_preferred)))::integer
    end as match_percent,
    case when cardinality(me.skills) > 0 then h.have end as match_have
) m;

grant select on public.job_feed to anon, authenticated;
