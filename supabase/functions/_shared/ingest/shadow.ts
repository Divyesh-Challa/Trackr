// The fast lane in dry-run mode, for the Edge Function shadow (gate T9): fetch and classify exactly as
// the live 5-minute run does, then record what it would have written. It never writes to `jobs`.

import type { BoardConfig } from "./boards.ts";
import type { HttpClient } from "./http.ts";
import type { JobRecord } from "./models.ts";
import { normalize } from "./pipeline.ts";
import type { PyDate } from "./pydt.ts";
import { collect, fastLaneFilter } from "./run.ts";
import type { RunStats, ShadowKey, ShadowStore } from "./store.ts";

export interface ShadowOptions {
  client: HttpClient;
  config: BoardConfig;
  store: ShadowStore;
  maxBoards?: number;
  today?: PyDate;
  /** This call's slice of the boards; a sweep is `count` calls, one per index. Default: the whole sweep. */
  shard?: { index: number; count: number };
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
  const runId = await store.shadowStart(shard.index, shard.count);
  try {
    // Same inputs as the live fast run: every stored posting's board, no aggregator lists.
    const stored = await store.knownPostings();
    const { postings, stats } = await collect({
      client: opts.client, config: opts.config, known: stored, fast: true, maxBoards: opts.maxBoards,
      skipKeys: new Set(stored.map((r) => r.key)), today: opts.today, shard,
    });
    stats.mode = "shadow-fast";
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
