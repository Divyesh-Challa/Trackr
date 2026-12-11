// The Workday queue in shadow mode: pg_cron job `ingest-shadow-workday` calls this every 30 seconds. One
// call at a time holds the lease and sweeps the Workday tenants most overdue for their tier (see
// runWorkdayLane); a call that finds the lease held does nothing. It records to ingest_shadow_runs /
// ingest_shadow_keys and never writes to `jobs`.
//
// A worker lives at most 150 s from its boot (Free plan) and serves later calls too, so each call only
// claims what fits in the time its worker has left. It is a function of its own so the boards lane's
// calls don't use up its workers' time.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { cronAuthorized } from "../_shared/cron-auth.ts";
import { loadWorkdayTenants, PoliteClient, runWorkdayLane, SupabaseStore } from "../_shared/ingest/mod.ts";
import { WORKDAY_TENANTS_YAML } from "../ingest-fast/config.gen.ts";

const BOOT = Date.now();
const WORKER_LIFE_MS = 150_000;
/** Kept back for the run's own database writes after the last request. */
const MARGIN_MS = 15_000;

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  if (!(await cronAuthorized(req))) return new Response("unauthorized", { status: 401 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const budgetMs = WORKER_LIFE_MS - (Date.now() - BOOT) - MARGIN_MS;
  const run = runWorkdayLane({
    client: new PoliteClient(), config: {}, store: new SupabaseStore(db), budgetMs,
    tenants: loadWorkdayTenants(WORKDAY_TENANTS_YAML),
  })
    .then((r) =>
      console.log(JSON.stringify(
        r ? { run: r.runId, lane: r.stats.lane, budget_s: Math.round(budgetMs / 1000), status: r.status, kept: r.stats.kept, new: r.stats.new }
        : { lane: "workday", idle: true, budget_s: Math.round(budgetMs / 1000) },
      ))
    )
    .catch((e) => console.error("workday run failed", e));

  if (typeof EdgeRuntime !== "undefined") {
    EdgeRuntime.waitUntil(run);
    return new Response("started", { status: 202 });
  }
  await run;
  return new Response("done", { status: 200 });
});
