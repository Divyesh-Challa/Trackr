-- The 4 shard calls fired together can land in one Edge Function isolate and exceed its memory limit
-- (seen on the first hosted runs, 2026-12-11). Give each shard its own minute in the 5-minute slot:
-- shard k runs at minute k, and a shard takes under 10 s, so no two overlap.
select cron.unschedule('ingest-shadow');

do $$
declare
  k integer;
begin
  for k in 0..3 loop
    perform cron.schedule(format('ingest-shadow-%s', k), format('%s-59/5 * * * *', k), format($job$
      select net.http_post(
        url := u.decrypted_secret,
        headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Content-Type', 'application/json'),
        body := jsonb_build_object('shard', %s, 'shards', 4),
        timeout_milliseconds := 10000
      )
      from vault.decrypted_secrets u, vault.decrypted_secrets s
      where u.name = 'ingest_fast_url' and s.name = 'ingest_cron_secret'
    $job$, k));
  end loop;
end;
$$;
