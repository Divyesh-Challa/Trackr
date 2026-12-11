// The fast lane in dry-run mode, for the Edge Function shadow (gate T9): fetch and classify exactly as
// the live 5-minute run does, then record what it would have written. It never writes to `jobs`.

import type { BoardConfig } from "./boards.ts";
import type { Board } from "./models.ts";
import type { HttpClient } from "./http.ts";
import type { JobRecord } from "./models.ts";
import { normalize } from "./pipeline.ts";
import type { PyDate } from "./pydt.ts";
import { collect, fastLaneFilter } from "./run.ts";
import type { RunStats, ShadowKey, ShadowRunInfo, ShadowStore } from "./store.ts";

export interface ShadowOptions {
  client: HttpClient;
  config: BoardConfig;
  store: ShadowStore;
  maxBoards?: number;
  today?: PyDate;
  /** This call's slice of the boards; a sweep is `count` calls, one per index. Default: the whole sweep. */
  shard?: { index: number; count: number };
  /** Lane name and cadence, recorded on the run. Default: the fast lane ("boards", every 5 minutes). */
  lane?: string;
  periodMin?: number;
  /**
   * A source lane (a Workday tier): scan exactly these boards. Postings the shadow already kept count as
   * stored, so their one-off detail fetches aren't repeated every sweep, as the live lane would skip them.
   */
  boards?: Board[];
}

export interface ShadowResult {
  runId: string;
  status: string;
  stats: RunStats;
  keys: ShadowKey[];
}

const repr = (e: unknown) => (e instanceof Error ? `${e.name}(${JSON.stringify(e.message)})` : String(e));

// deno-lint-ignore no-explicit-any
function sortKeys(v: any): any {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}

/** sha-256 of the record with its keys sorted, so the same record always hashes the same. */
export async function recordHash(r: JobRecord): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(sortKeys(r)));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function runShadow(opts: ShadowOptions): Promise<ShadowResult> {
  const { store } = opts;
  const shard = opts.shard ?? { index: 0, count: 1 };
  const periodMin = opts.periodMin ?? 5;
  const info: ShadowRunInfo = { lane: opts.lane ?? "boards", periodMin, shard: shard.index, shards: shard.count };
  const runId = await store.shadowStart(info);
  try {
    // The fast lane's inputs: every stored posting's board, no aggregator lists. A source lane scans
    // only its own boards.
    const stored = await store.knownPostings();
    const skipKeys = new Set(stored.map((r) => r.key));
    if (opts.boards) for (const k of await store.shadowKeys()) skipKeys.add(k);
    const { postings, stats } = await collect({
      client: opts.client, config: opts.config, known: stored, fast: true, maxBoards: opts.maxBoards,
      skipKeys, today: opts.today, shard, boards: opts.boards,
      sweep: Math.floor(Date.now() / (periodMin * 60_000)),
    });
    stats.mode = "shadow-fast";
    stats.lane = info.lane;
    stats.known = stored.length;
    const result = normalize(postings, opts.today);
    const isNew = fastLaneFilter(stored);
    const keys: ShadowKey[] = await Promise.all(result.records.map(async (r) => ({
      key: r.job_url_canonical, source: r.source, company_name: r.company_name, title: r.title,
      hash: await recordHash(r), is_new: isNew(r),
    })));
    stats.kept_by_source = result.kept_by_source;
    stats.kept = keys.length;
    stats.new = keys.filter((k) => k.is_new).length;
    const status = stats.errors.length ? "partial" : "succeeded";
    await store.shadowFinish(runId, status, stats, keys);
    return { runId, status, stats, keys };
  } catch (exc) {
    const stats = { mode: "shadow-fast", fatal: repr(exc).slice(0, 1000) };
    await store.shadowFinish(runId, "failed", stats, []).catch(() => {});
    throw exc;
  }
}
