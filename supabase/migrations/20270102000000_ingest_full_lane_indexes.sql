-- Free-plan load fix, part two: stop the full pass's minute tick reading whole tables.
--
-- Every minute the ingest-full cron job runs ingest_full_tick(), and every step claim runs
-- ingest_full_next(). Both run ingest_full_sweep() and ingest_full_busy(), which look for the full lane's
-- running steps in ingest_runs and for open groups in ingest_full_groups, and the hourly
-- ingest_full_close() reads its pass's steps from ingest_runs five times. None of those filters had an
-- index, so each tick scanned ingest_runs (30 days of every lane's runs, 45,000 rows and 43 MB on
-- production on 2027-01-02) twice and ingest_full_groups three times: about 10,000 buffer pages a
-- minute. On the Nano server those shared buffers do not fit in memory, so the pages come back from swap,
-- which spends the disk IO budget whose exhaustion stalled the database.
--
-- Each partial index holds only the rows its lookups want, so no function changes.

-- The full lane's running steps: usually none or one.
create index if not exists ingest_runs_full_running_idx on public.ingest_runs (started_at)
  where status = 'running' and (stats->>'lane') = 'full';

-- The full lane's steps by pass: about 20 rows a pass.
create index if not exists ingest_runs_full_pass_idx on public.ingest_runs ((stats->>'pass'))
  where (stats->>'lane') = 'full';

-- Groups still queued or claimed: only the open pass's.
create index if not exists ingest_full_groups_open_idx on public.ingest_full_groups (pass_id)
  where status in ('queued', 'claimed');
