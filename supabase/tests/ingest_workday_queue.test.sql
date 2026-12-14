-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

delete from public.ingest_workday_sweeps;
delete from public.ingest_workday_tenants;
update public.ingest_workday_lease set held_until = '-infinity';

create temp table tenants as select $$[
  {"slug": "a/hot", "tier": "hot", "period_min": 5},
  {"slug": "b/warm", "tier": "warm", "period_min": 15},
  {"slug": "c/cold", "tier": "cold", "period_min": 60}
]$$::jsonb as t;

select results_eq(
  $$ select slug, sweeps from public.ingest_workday_claim((select t from tenants), 2, 150) $$,
  $$ values ('a/hot', 0), ('b/warm', 0) $$,
  'the first claim takes the most overdue tenants, shortest period first, up to the limit');
select is_empty(
  $$ select * from public.ingest_workday_claim((select t from tenants), 2, 150) $$,
  'a held lease claims nothing');

select public.ingest_workday_release();
select results_eq(
  $$ select slug, sweeps from public.ingest_workday_claim((select t from tenants), 2, 150) $$,
  $$ values ('c/cold', 0) $$,
  'after a release only the tenant not swept yet is due');

select public.ingest_workday_release();
select is_empty(
  $$ select * from public.ingest_workday_claim((select t from tenants), 2, 150) $$,
  'nothing is due right after every tenant was swept');
select ok((select held_until <= now() from public.ingest_workday_lease), 'with nothing due the lease is released at once');

-- 90% of a period counts as due, so a sweep that started a few seconds late still runs this minute.
update public.ingest_workday_tenants set last_swept_at = now() - interval '4 minutes 36 seconds' where slug = 'a/hot';
update public.ingest_workday_tenants set last_swept_at = now() - interval '10 minutes' where slug = 'b/warm';
select results_eq(
  $$ select slug, sweeps from public.ingest_workday_claim((select t from tenants), 5, 150) $$,
  $$ values ('a/hot', 1) $$,
  'a tenant is due at 90% of its period, and its sweep number counts up');
select is((select sweeps from public.ingest_workday_tenants where slug = 'a/hot'), 2, 'the tenant row counts its sweeps');
select is((select count(*)::int from public.ingest_workday_sweeps), 4, 'every claim is logged');

-- A lease left by a killed call expires.
update public.ingest_workday_lease set held_until = now() - interval '1 second';
update public.ingest_workday_tenants set last_swept_at = now() - interval '1 hour';
select is((select count(*)::int from public.ingest_workday_claim((select t from tenants), 5, 150)), 3,
  'an expired lease is taken again');

-- Claims fit the request budget by cost, in overdue order.
select public.ingest_workday_release();
update public.ingest_workday_tenants set last_swept_at = now() - interval '2 hours';
select results_eq(
  $$ select slug from public.ingest_workday_claim($j$[
    {"slug": "a/hot", "tier": "hot", "period_min": 5, "cost": 1},
    {"slug": "b/warm", "tier": "warm", "period_min": 15, "cost": 2},
    {"slug": "c/cold", "tier": "cold", "period_min": 60, "cost": 2}
  ]$j$::jsonb, 3, 150) $$,
  $$ values ('a/hot'), ('b/warm') $$,
  'tenants are claimed while their summed cost fits the budget');
select public.ingest_workday_release();
update public.ingest_workday_tenants set last_swept_at = now() - interval '2 hours';
select is_empty(
  $$ select * from public.ingest_workday_claim($j$[{"slug": "b/warm", "tier": "warm", "period_min": 15, "cost": 2}]$j$::jsonb, 1, 150) $$,
  'a tenant that costs more than the budget is not claimed');

-- Tier health: gaps between one tenant's sweeps against its period.
delete from public.ingest_workday_sweeps;
insert into public.ingest_workday_sweeps (slug, tier, period_min, swept_at) values
  ('a/hot', 'hot', 5, '2026-12-11 10:00Z'), ('a/hot', 'hot', 5, '2026-12-11 10:05Z'),
  ('a/hot', 'hot', 5, '2026-12-11 10:10Z'), ('a/hot', 'hot', 5, '2026-12-11 10:20Z');
select results_eq(
  $$ select sweeps::int, median_gap_min, max_gap_min, late::int from public.ingest_workday_tiers where tier = 'hot' $$,
  $$ values (4, 5.0, 10.0, 1) $$,
  'the tier view reports sweep gaps and late sweeps');

select ok(not has_function_privilege('authenticated', 'public.ingest_workday_claim(jsonb, integer, integer)', 'execute'),
  'signed-in users cannot claim');
select ok(not has_table_privilege('authenticated', 'public.ingest_workday_tenants', 'select'),
  'signed-in users cannot read the tenant state');
select is(
  (select count(*)::int from cron.job where jobname = 'ingest-workday'), 1,
  'one live Workday job replaces the shadow and per-tier jobs');

select * from finish();
rollback;
