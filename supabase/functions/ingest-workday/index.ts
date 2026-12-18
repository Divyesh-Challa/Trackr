// The live Workday queue on Edge Functions: pg_cron job `ingest-workday` calls this every 30 seconds.
// One call at a time holds the lease and sweeps the Workday tenants most overdue for their tier (see
// runWorkdayIngest); a call that finds the lease held does nothing. New postings are written live to
// `jobs` via SupabaseStore and trigger Web Push alerts. With what its searches leave of the budget, a call
// also checks a few stored postings' own pages and closes those Workday took down (checkWorkdayPages).
//
// A worker lives at most WORKER_LIFE_MS from its boot (150_000 ms Free default, 400_000 ms on Pro) and
// serves later calls too, so each call only claims what fits in the time its worker has left. It is a
// function of its own so the boards lane's calls don't use up its workers' time.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { cronAuthorized } from "../_shared/cron-auth.ts";
import { loadWorkdayTenants, PoliteClient, runWorkdayIngest, postDiscordRoles, sendAlerts, SupabaseStore, workerLifeMs } from "../_shared/ingest/mod.ts";
import { WORKDAY_TENANTS_YAML } from "../ingest-fast/config.gen.ts";

const BOOT = Date.now();
/** Kept back for the run's own database writes and push alerts after the last request. */
const MARGIN_MS = 15_000;

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  if (!(await cronAuthorized(req))) return new Response("unauthorized", { status: 401 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const lifeMs = workerLifeMs(Deno.env.get("WORKER_LIFE_MS"));
  const budgetMs = lifeMs - (Date.now() - BOOT) - MARGIN_MS;
  const run = runWorkdayIngest({
    client: new PoliteClient(),
    config: {},
    store: new SupabaseStore(db),
    budgetMs,
    tenants: loadWorkdayTenants(WORKDAY_TENANTS_YAML),
    alerts: (store) => sendAlerts(store),
    discord: () => postDiscordRoles(new SupabaseStore(db)),
  })
    .then((r) =>
      console.log(JSON.stringify(
        r
          ? {
            run: r.runId,
            lane: r.stats.lane,
            budget_s: Math.round(budgetMs / 1000),
            status: r.status,
            kept: r.stats.kept,
            inserted: r.inserted,
            alerts: r.stats.alerts,
        discord: r.stats.discord,
            pages: r.stats.page_checks,
          }
          : { lane: "workday", idle: true, budget_s: Math.round(budgetMs / 1000) },
      ))
    )
    .catch((e) => console.error("workday ingest failed", e));

  if (typeof EdgeRuntime !== "undefined") {
    EdgeRuntime.waitUntil(run);
    return new Response("started", { status: 202 });
  }
  await run;
  return new Response("done", { status: 200 });
});
