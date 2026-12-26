-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'pager@test.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'other@test.local');
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('00000000-0000-0000-0000-0000000000a1', 'https://push.test/pager', 'k', 'a'),
  ('00000000-0000-0000-0000-0000000000a2', 'https://push.test/other', 'k', 'a');
insert into public.feature_flag_overrides (key, user_id, enabled) values
  ('ops_pager', '00000000-0000-0000-0000-0000000000a1', true);

-- Only the service role sees or runs any of it.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select throws_ok($$ select * from public.monitors $$, '42501', null, 'users cannot read monitors');
select throws_ok($$ select * from public.monitor_incidents $$, '42501', null, 'users cannot read incidents');
select throws_ok($$ insert into public.monitor_errors (source, message) values ('stripe_webhook', 'x') $$, '42501', null, 'users cannot write errors');
select throws_ok($$ select * from public.monitor_tick() $$, '42501', null, 'users cannot tick');
select throws_ok($$ select * from public.monitor_pager_subscriptions() $$, '42501', null, 'users cannot list pager devices');
reset role;
set local role service_role;

-- The test monitor: open once, quiet while it stays breached, resolved when switched off.
-- (Other checks may breach on local data, so each assertion looks only at its own key.)
update public.monitors set enabled = true where key = 'test';
select is((select kind from public.monitor_tick() where key = 'test'), 'open', 'enabling test opens an incident');
select is((select count(*)::int from public.monitor_tick() where key = 'test'), 0, 'a still-open incident is not re-paged early');
update public.monitor_incidents set last_paged_at = now() - interval '7 hours' where key = 'test' and resolved_at is null;
select is((select kind from public.monitor_tick() where key = 'test'), 'repage', 're-paged after 6 hours');
update public.monitors set enabled = false where key = 'test';
select is((select kind from public.monitor_tick() where key = 'test'), 'resolved', 'disabling test resolves it');

-- Stripe webhook failures.
insert into public.monitor_errors (source, message) values ('stripe_webhook', 'customer.subscription.updated: no user');
select ok((select breached from public.monitor_checks() where key = 'stripe_webhook_errors'), 'a webhook failure breaches');

-- A source whose last 3 runs kept far fewer postings than its 7-day median.
insert into public.ingest_runs (started_at, finished_at, status, stats)
select now() - make_interval(hours => g), now() - make_interval(hours => g), 'succeeded',
       jsonb_build_object('mode', 'fast', 'kept_by_source', jsonb_build_object('zz-test', 40))
from generate_series(4, 20) g;
insert into public.ingest_runs (started_at, finished_at, status, stats)
select now() - make_interval(mins => g), now() - make_interval(mins => g), 'succeeded',
       jsonb_build_object('mode', 'fast', 'kept_by_source', '{}'::jsonb)
from generate_series(1, 3) g;
select ok((select breached from public.monitor_checks() where key = 'source_drop:fast:zz-test'), 'a source that vanished from recent runs breaches');
select ok(not (select breached from public.monitor_checks() where key = 'ingest_fast_stale'), 'a fast run a minute ago is fresh');

-- Uneven fast shards compare only against their own shard history, never against other shards or whole sweeps.
insert into public.ingest_runs (started_at, finished_at, status, stats)
select now() - make_interval(hours => g), now() - make_interval(hours => g), 'succeeded',
       jsonb_build_object('mode', 'fast', 'lane', 'boards', 'shard', '0/4', 'kept_by_source', jsonb_build_object('zz-shard', 50))
from generate_series(1, 6) g;
insert into public.ingest_runs (started_at, finished_at, status, stats)
select now() - make_interval(mins => g), now() - make_interval(mins => g), 'succeeded',
       jsonb_build_object('mode', 'fast', 'lane', 'boards', 'shard', '1/4', 'kept_by_source', jsonb_build_object('zz-shard', 12))
from generate_series(1, 6) g;
select ok(not (select breached from public.monitor_checks() where key = 'source_drop:fast:0/4:zz-shard'), 'shard 0/4 stays healthy against its own median');
select ok(not (select breached from public.monitor_checks() where key = 'source_drop:fast:1/4:zz-shard'), 'smaller shard 1/4 does not falsely breach against larger shard 0/4');

-- A live Edge lane that stopped starting runs, and muting just that subject.
insert into public.ingest_runs (started_at, status, stats)
values (now() - interval '40 minutes', 'failed', '{"lane": "zz-lane", "mode": "fast"}'::jsonb);
select ok((select breached from public.monitor_checks() where key = 'edge_heartbeat:zz-lane'), 'an idle live lane breaches');
insert into public.monitors (key, enabled, threshold, note) values ('edge_heartbeat:zz-lane', false, 0, 'muted');
select is((select count(*)::int from public.monitor_checks() where key = 'edge_heartbeat:zz-lane'), 0, 'a disabled subject row mutes it');
select is((select value from public.monitor_checks() where key = 'edge_failures:zz-lane'), 1::numeric, 'a failure in the last hour counts');

-- Hourly full lane reports failures/kills without false-alarming the 15-min heartbeat.
insert into public.ingest_runs (started_at, status, stats)
values (now() - interval '25 minutes', 'running', '{"lane": "full", "mode": "full"}'::jsonb);
select is((select value from public.monitor_checks() where key = 'edge_failures:full'), 1::numeric, 'a killed full-lane run counts as an edge failure');
select is((select count(*)::int from public.monitor_checks() where key = 'edge_heartbeat:full'), 0, 'hourly full lane does not trigger the 15-min edge_heartbeat');

-- Pages go only to devices of users with the ops_pager override.
select is((select array_agg(endpoint) from public.monitor_pager_subscriptions()), array['https://push.test/pager'], 'only pager devices');
reset role;
select is((select count(*)::int from public.monitor_incidents where key = 'test' and resolved_at is not null), 1, 'the resolved incident is kept');

-- Database size: alert at 350 MB, and stale run rows are pruned by the tick.
select is((select threshold from public.monitors where key = 'db_size'), 350::numeric, 'the database-size alert is set at 350 MB');
select ok((select value from public.monitor_checks() where key = 'db_size') > 0, 'the database size is measured');
update public.monitors set threshold = 0 where key = 'db_size';
select ok((select breached from public.monitor_checks() where key = 'db_size'), 'a database at or above the threshold breaches');
update public.monitors set threshold = 350 where key = 'db_size';
select ok(not (select breached from public.monitor_checks() where key = 'db_size'), 'a test database under 350 MB does not breach');

insert into public.ingest_runs (started_at, status, stats) values
  (now() - interval '31 days', 'succeeded', '{"lane": "zz-stale", "mode": "fast"}'),
  (now() - interval '2 days', 'succeeded', '{"lane": "zz-recent", "mode": "fast"}');
do $$ begin perform public.monitor_tick(); end $$;
select is((select count(*)::int from public.ingest_runs where stats->>'lane' = 'zz-stale'), 0, 'run rows older than 30 days are pruned');
select is((select count(*)::int from public.ingest_runs where stats->>'lane' = 'zz-recent'), 1, 'run rows inside 30 days are kept');

-- Load fix: the speed check counts a posting only when its company was watched before it was posted, and
-- the source-drop baseline is the exact 7-day median, an absent source counting 0 (see the monitors load fix migration).
insert into public.jobs (source, source_id, company_name, title, job_url, job_url_canonical, posted_at, first_seen_at)
values ('greenhouse', 'zz-old', 'ZZ Lag Co', 'Earlier role', 'https://x.test/zz-old', 'https://x.test/zz-old', now() - interval '3 days', now() - interval '3 days');
insert into public.jobs (source, source_id, company_name, title, job_url, job_url_canonical, posted_at, first_seen_at)
select 'greenhouse', 'zz-lag-' || g, 'zz lag co', 'Role ' || g, 'https://x.test/zz-lag-' || g, 'https://x.test/zz-lag-' || g,
  now() - interval '2 hours', now() - interval '1 hour'
from generate_series(1, 12) g;
insert into public.jobs (source, source_id, company_name, title, job_url, job_url_canonical, posted_at, first_seen_at)
select 'greenhouse', 'zz-new-' || g, 'ZZ New Co', 'Role ' || g, 'https://x.test/zz-new-' || g, 'https://x.test/zz-new-' || g,
  now() - interval '31 minutes', now() - interval '30 minutes'
from generate_series(1, 12) g;
select is((select value from public.monitor_checks() where key = 'latency_p50'), 60::numeric,
  'a posting from an already-watched company is timed from posting to first sighting');
select ok((select summary from public.monitor_checks() where key = 'latency_p50') like '% over 12 postings%',
  'postings from a company first seen only now are left out of the speed check');

-- Six runs of one shard: values 0, 0, 10, 20, 30, 40 (two runs lack the source), so the median is 15.
insert into public.ingest_runs (started_at, finished_at, status, stats)
select now() - make_interval(hours => h), now() - make_interval(hours => h), 'succeeded',
  jsonb_build_object('mode', 'fast', 'shard', 'zz/2',
    'kept_by_source', case when h <= 2 then '{}'::jsonb else jsonb_build_object('zz-med', (h - 2) * 10) end)
from generate_series(1, 6) h;
select ok((select summary from public.monitor_checks() where key = 'source_drop:fast:zz/2:zz-med') like '% median of 15',
  'the 7-day baseline over an even number of runs averages the two middle values');
select ok((select breached from public.monitor_checks() where key = 'source_drop:fast:zz/2:zz-med'),
  'a source absent from its last runs counts as zero and breaches');
-- Five runs of another shard: 12, 14, 16, 18, 50 newest first, so the baseline is 16 and the last three median 14.
insert into public.ingest_runs (started_at, finished_at, status, stats)
select now() - make_interval(hours => h), now() - make_interval(hours => h), 'succeeded',
  jsonb_build_object('mode', 'fast', 'shard', 'zz/3',
    'kept_by_source', jsonb_build_object('zz-odd', (array[12, 14, 16, 18, 50])[h]))
from generate_series(1, 5) h;
select is((select value from public.monitor_checks() where key = 'source_drop:fast:zz/3:zz-odd'), 0.88,
  'the last three runs are compared with the median of an odd number of runs');

-- Cron run history: rows older than three days go, including runs that never recorded an end (runid is
-- given because the test role cannot draw from cron's sequence).
insert into cron.job_run_details (jobid, runid, database, username, command, status, start_time, end_time) values
  (-1, -1, 'postgres', 'postgres', 'zz-old', 'succeeded', now() - interval '5 days', now() - interval '5 days'),
  (-1, -2, 'postgres', 'postgres', 'zz-never-ended', 'starting', now() - interval '5 days', null),
  (-1, -3, 'postgres', 'postgres', 'zz-recent', 'succeeded', now() - interval '1 hour', now() - interval '1 hour');
select is(public.prune_cron_history(), 2::bigint, 'two rows older than three days are pruned');
select is((select command from cron.job_run_details where jobid = -1), 'zz-recent', 'the recent history row is kept');
select ok(exists (select 1 from cron.job where jobname = 'prune-cron-history'), 'the daily prune is scheduled');

select * from finish();
rollback;
