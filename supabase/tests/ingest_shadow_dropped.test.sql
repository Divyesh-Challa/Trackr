-- Run with: supabase test db
-- Intent: the Edge-versus-Python ingest shadow is dropped, and the monitor tick still runs without it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

select hasnt_table('public', 'ingest_shadow_runs', 'the shadow run log table is dropped');
select hasnt_table('public', 'ingest_shadow_keys', 'the shadow key table is dropped');
select hasnt_view('public', 'ingest_shadow_health', 'the shadow health view is dropped');
select hasnt_view('public', 'ingest_shadow_diff', 'the shadow diff view is dropped');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'ingest\_shadow%'),
  0,
  'no ingest_shadow function is left in public');
select lives_ok($$ select * from public.monitor_tick() $$, 'monitor_tick runs without the shadow tables');

select * from finish();
rollback;
