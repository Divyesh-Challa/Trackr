// The full ingest pass on Edge Functions. Deployable but not scheduled: the hourly full pass still runs on
// GitHub through pg_cron `ingest-jobs`, because this whole pass in one request exceeds the 2 s CPU limit.
// It gets a schedule once it is split into calls that each fit.
// Fetches aggregator lists and active company boards, enriches missing descriptions within the remaining
// worker wall-clock budget, upserts kept postings, sends Web Push alerts, and runs closures
// (deactivate, markMissing, expire).
//
// Auth: `Authorization: Bearer <INGEST_CRON_SECRET>` (the vault's `ingest_cron_secret`). JWT checks are
// off for this function (config.toml) so the cron needs no user token.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { cronAuthorized } from "../_shared/cron-auth.ts";
import { PoliteClient, runIngest, postDiscordRoles, sendAlerts, SupabaseStore, workerLifeMs } from "../_shared/ingest/mod.ts";
import { BOARDS_YAML, SEEDS_YAML } from "../ingest-fast/config.gen.ts";

/** Kept back for upsert, Web Push alerts, and closure RPCs after enrichment finishes. */
const MARGIN_MS = 25_000;
const MAX_ENRICH_BUDGET_S = 180;

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  if (!(await cronAuthorized(req))) return new Response("unauthorized", { status: 401 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const config = { boardsYaml: BOARDS_YAML, seedsYaml: SEEDS_YAML };
  const startedAt = Date.now();
  const lifeMs = workerLifeMs(Deno.env.get("WORKER_LIFE_MS"));
  const enrichBudgetS = () => {
    const remainingS = Math.floor((lifeMs - (Date.now() - startedAt) - MARGIN_MS) / 1000);
    return Math.max(0, Math.min(MAX_ENRICH_BUDGET_S, remainingS));
  };

  const run = runIngest({
    client: new PoliteClient(),
    config,
    store: new SupabaseStore(db),
    fast: false,
    lane: "full",
    alerts: (store) => sendAlerts(store),
    discord: () => postDiscordRoles(new SupabaseStore(db)),
    enrichBudgetS,
  })
    .then((r) =>
      console.log(JSON.stringify({
        run: r.runId,
        lane: r.stats.lane,
        status: r.status,
        kept: r.stats.kept,
        inserted: r.inserted,
        updated: r.updated,
        deactivated: r.deactivated,
        enriched: r.stats.enriched,
        alerts: r.stats.alerts,
        discord: r.stats.discord,
      }))
    )
    .catch((e) => console.error("full ingest failed", e));

  if (typeof EdgeRuntime !== "undefined") {
    EdgeRuntime.waitUntil(run);
    return new Response("started", { status: 202 });
  }
  await run;
  return new Response("done", { status: 200 });
});
