-- Re-tag stored roles for the new software rule in ingest/classify.py and classify.ts: the bare words
-- "engineering intern" and "development" no longer mean software, and "compiler", "linux" and "SW" now do.
-- Each hourly pass rewrites the disciplines of roles still listed, but closed roles keep the tags they had,
-- and the monthly reports count them.
--
-- \y is Postgres's word boundary (\b means backspace in its regexes). SOFTWARE is the new rule's pattern.
-- A role whose software tag came from a list's category rather than its title can lose it here when its
-- title only says "engineering intern" or "development"; the next pass gives it back if the role is still listed.
with rule as (
  select '\y(software|developer|programmer|backend|back-end|front[- ]?end|full[- ]?stack|mobile|ios|android|'
    || 'web|devops|sre|site reliability|platform|cloud|qa\y|quality assurance|test automation|sdet|compiler|'
    || 'linux|sw\y|game|computer science|cs\y|app(lication)? dev)' as software
)
update public.jobs j
set disciplines = case
    when 'software' = any (j.disciplines) then coalesce(nullif(array_remove(j.disciplines, 'software'), '{}'), '{other}')
    else array_append(array_remove(j.disciplines, 'other'), 'software')
  end
from rule
where ('software' = any (j.disciplines) and j.title ~* '\y(engineering intern|development)' and j.title !~* rule.software)
   or (not 'software' = any (j.disciplines) and j.title ~* '\y(compiler|linux|sw\y)');

-- November 2026's report was built with the old rule ("Software led with 155 roles"), so it is rebuilt from
-- the re-tagged rows: a one-time exception to reports staying as built. build_monthly_report skips a month
-- that already has a row, so the row is deleted first. Every figure is recounted from today's rows.
delete from public.monthly_reports where month = '2026-11-01';
select public.build_monthly_report('2026-11-01');
