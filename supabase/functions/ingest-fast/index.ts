// The live fast lane on Edge Functions: pg_cron jobs `ingest-fast-0..3` call this staggered across
// each 5-minute slot. It scans this shard's company boards, upserts brand-new postings into `jobs`
// via SupabaseStore, and sends Web Push alerts for matching subscriptions.
//
// Body: {shard, shards}: this call's slice of the fast lane's boards (every 5 minutes). Workday runs in
// its own function, ingest-workday, and the hourly full pass still runs on GitHub (pg_cron ingest-jobs).
//
// Auth: `Authorization: Bearer <INGEST_CRON_SECRET>` (the vault's `ingest_cron_secret`). JWT checks are
// off for this function (config.toml) so the cron needs no user token.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { cronAuthorized } from "../_shared/cron-auth.ts";
import { PoliteClient, runIngest, postDiscordRoles, sendAlerts, SupabaseStore } from "../_shared/ingest/mod.ts";
import { BOARDS_YAML, SEEDS_YAML } from "./config.gen.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  if (!(await cronAuthorized(req))) return new Response("unauthorized", { status: 401 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const config = { boardsYaml: BOARDS_YAML, seedsYaml: SEEDS_YAML };
  // The cron splits each sweep into `shards` calls so each stays under the per-request CPU and memory limits.
  const body = await req.json().catch(() => ({}));
  const count = Number.isInteger(body.shards) && body.shards > 0 && body.shards <= 16 ? body.shards : 1;
  const index = Number.isInteger(body.shard) && body.shard >= 0 && body.shard < count ? body.shard : 0;
  const run = runIngest({
    client: new PoliteClient(),
    config,
    store: new SupabaseStore(db),
    fast: true,
    shard: { index, count },
    lane: "boards",
    alerts: (store) => sendAlerts(store),
    discord: () => postDiscordRoles(new SupabaseStore(db)),
  })
    .then((r) =>
      console.log(JSON.stringify({
        run: r.runId,
        lane: r.stats.lane,
        shard: `${index}/${count}`,
        status: r.status,
        kept: r.stats.kept,
        inserted: r.inserted,
        alerts: r.stats.alerts,
        discord: r.stats.discord,
      }))
    )
    .catch((e) => console.error("fast ingest failed", e));

  // Answer the cron at once and keep running until the sweep ends (or the wall-clock limit stops it).
  if (typeof EdgeRuntime !== "undefined") {
    EdgeRuntime.waitUntil(run);
    return new Response("started", { status: 202 });
  }
  await run;
  return new Response("done", { status: 200 });
});
