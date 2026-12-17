-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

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

select * from finish();
rollback;
