// The hourly full ingest pass, one step per call: pg_cron job `ingest-full` calls this every minute when
// a step is ready (see migration ingest_full_steps). A call runs the next step that fits what its worker
// has left: the pass's lists step (aggregator lists, then the boards to sweep, staged as groups), or a
// board step (the heaviest queued groups that fit, written and alerted). The database closes the pass
// (list closures, the missing check, expiry) when no group is left.
//
// A worker may use 2 s of CPU in all (1 s retires it once its current calls end, 2 s stops it), lives at
// most WORKER_LIFE_MS from its boot, and serves later calls too, so each call claims work against the
// CPU and time this worker has left. Costs are estimates (see BOARD_CPU); a step stopped by a limit is
// failed by the next call, its companies are spared from that pass's missing check, and its boards are
// sized up for the next pass.
//
// Auth: `Authorization: Bearer <INGEST_CRON_SECRET>` (the vault's `ingest_cron_secret`). JWT checks are
// off for this function (config.toml) so the cron needs no user token.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { cronAuthorized } from "../_shared/cron-auth.ts";
import {
  PoliteClient, postDiscordRoles, runFullBoards, runFullLists, sendAlerts, STEP_MAX_KB, type StepResult, SupabaseStore,
  workerLifeMs,
} from "../_shared/ingest/mod.ts";
import { BOARDS_YAML, SEEDS_YAML } from "../ingest-fast/config.gen.ts";

const BOOT = Date.now();

/** CPU estimates (ms, on Supabase's hosted workers) for planning a worker's 2 s. */
export const CPU = {
  /**
   * The whole worker may plan this much. Over 41 hosted workers (2026-12-22) these costs missed the CPU
   * used by -144 to +315 ms, the most for a step that fetched ENRICH.max descriptions, so 1,200 keeps the
   * worst case near 1,520 ms, under the 2 s stop.
   */
  limit: 1_200,
  /** Booting the worker and loading this module. */
  boot: 150,
  /** A step's own fixed work: claiming, writing, alerts. */
  step: 150,
  /** The lists step: three lists, up to MAX_RESOLVE new short links, every board's group. */
  lists: 900,
  /** Below this, a board step is not worth starting in this worker. */
  minBoards: 100,
};
/** Wall time kept back after the boards: writes, alerts and the last description fetches. */
const WRITE_MS = 25_000;
/** A lists step needs this much worker life: the lists, and short links not resolved before. */
const LISTS_LIFE_MS = 100_000;
/**
 * Short links a lists step resolves that no earlier pass did. Each costs about 3 ms of CPU (TLS
 * handshakes); 160 unresolved took 480 ms on 2026-12-18. The rest keep their short link until a later
 * pass resolves them, and resolved links are kept for 7 days, so after the first passes only new ones
 * are asked.
 */
const MAX_RESOLVE = 40;
const ENRICH = { max: 10, maxS: 40 };

let plannedMs = CPU.boot;
let steps = 0;
let busy = false;

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  if (!(await cronAuthorized(req))) return new Response("unauthorized", { status: 401 });
  if (busy) return new Response("busy", { status: 202 });

  const lifeMs = workerLifeMs(Deno.env.get("WORKER_LIFE_MS"));
  const leftMs = () => lifeMs - (Date.now() - BOOT);
  const budgetMs = CPU.limit - plannedMs - CPU.step;
  const wallMs = leftMs() - WRITE_MS;
  if (budgetMs < CPU.minBoards || wallMs < 10_000) return new Response("worker spent", { status: 202 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const store = new SupabaseStore(db);
  const config = { boardsYaml: BOARDS_YAML, seedsYaml: SEEDS_YAML };
  const client = new PoliteClient();

  busy = true;
  const run = (async (): Promise<StepResult | null> => {
    const fresh = steps === 0 && budgetMs >= CPU.lists && leftMs() >= LISTS_LIFE_MS;
    // The claim holds until this worker can no longer be running the step.
    const step = await store.fullNext(budgetMs, wallMs, STEP_MAX_KB, fresh, leftMs() / 1000 + 5);
    if (!step) return null;
    steps += 1;
    if (step.step === "lists") {
      plannedMs += CPU.step + CPU.lists;
      return await runFullLists({ client, config, store, step, maxResolve: MAX_RESOLVE });
    }
    plannedMs += CPU.step + step.groups.reduce((n, g) => n + g.cost_ms, 0);
    return await runFullBoards({
      client, config, store, step,
      enrichMax: ENRICH.max,
      enrichBudgetS: () => Math.max(0, Math.min(ENRICH.maxS, Math.floor((leftMs() - WRITE_MS) / 1000))),
      alerts: (s) => sendAlerts(s),
      discord: () => postDiscordRoles(store),
    });
  })()
    .then((r) =>
      console.log(JSON.stringify(
        r
          ? {
            run: r.runId,
            lane: "full",
            step: r.stats.step,
            status: r.status,
            groups: r.stats.groups,
            est_ms: r.stats.est_ms,
            planned_ms: plannedMs,
            kept: r.stats.kept,
            enriched: r.stats.enriched,
            alerts: r.stats.alerts,
            discord: r.stats.discord,
          }
          : { lane: "full", idle: true, planned_ms: plannedMs },
      ))
    )
    .catch((e) => console.error("full ingest step failed", e))
    .finally(() => (busy = false));

  if (typeof EdgeRuntime !== "undefined") {
    EdgeRuntime.waitUntil(run);
    return new Response("started", { status: 202 });
  }
  await run;
  return new Response("done", { status: 200 });
});
