// The fast lane on Edge Functions, in shadow mode: pg_cron jobs `ingest-shadow-*` call this beside the
// live Python fast lane. It fetches and classifies and records what it would have written
// (ingest_shadow_runs / ingest_shadow_keys); it never writes to `jobs`.
//
// Body: {shard, shards} for the fast lane's boards (every 5 minutes), or
// {lane: "workday", tier: "hot" | "warm" | "cold", shard, shards} for a Workday tier.
//
// Auth: `Authorization: Bearer <INGEST_CRON_SECRET>` (the vault's `ingest_cron_secret`). JWT checks are
// off for this function (config.toml) so the cron needs no user token.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { loadWorkdayTenants, PoliteClient, runShadow, SupabaseStore } from "../_shared/ingest/mod.ts";
import { BOARDS_YAML, SEEDS_YAML, WORKDAY_TENANTS_YAML } from "./config.gen.ts";

/** Minutes between sweeps of each Workday tier (its cron schedule). */
const WORKDAY_PERIOD_MIN: Record<string, number> = { hot: 5, warm: 15, cold: 60 };

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

async function sha(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function authorized(req: Request): Promise<boolean> {
  const secret = Deno.env.get("INGEST_CRON_SECRET");
  if (!secret) return false;
  // Compare digests, so the comparison takes the same time whatever the input.
  return (await sha(req.headers.get("Authorization") ?? "")) === (await sha(`Bearer ${secret}`));
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  if (!(await authorized(req))) return new Response("unauthorized", { status: 401 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const config = { boardsYaml: BOARDS_YAML, seedsYaml: SEEDS_YAML };
  // The cron splits each sweep into `shards` calls so each stays under the per-request CPU and memory limits.
  const body = await req.json().catch(() => ({}));
  const count = Number.isInteger(body.shards) && body.shards > 0 && body.shards <= 16 ? body.shards : 1;
  const index = Number.isInteger(body.shard) && body.shard >= 0 && body.shard < count ? body.shard : 0;
  const tier = typeof body.tier === "string" ? body.tier : "";
  if (body.lane === "workday" && !Object.hasOwn(WORKDAY_PERIOD_MIN, tier)) return new Response("unknown tier", { status: 400 });
  const lane = body.lane === "workday"
    ? {
      lane: `workday-${tier}`,
      periodMin: WORKDAY_PERIOD_MIN[tier],
      boards: loadWorkdayTenants(WORKDAY_TENANTS_YAML).filter((b) => b.tier === tier),
    }
    : {};
  const run = runShadow({ client: new PoliteClient(), config, store: new SupabaseStore(db), shard: { index, count }, ...lane })
    .then((r) => console.log(JSON.stringify({ run: r.runId, lane: r.stats.lane, shard: `${index}/${count}`, status: r.status, kept: r.stats.kept, new: r.stats.new })))
    .catch((e) => console.error("shadow run failed", e));

  // Answer the cron at once and keep running until the sweep ends (or the wall-clock limit stops it).
  if (typeof EdgeRuntime !== "undefined") {
    EdgeRuntime.waitUntil(run);
    return new Response("started", { status: 202 });
  }
  await run;
  return new Response("done", { status: 200 });
});
