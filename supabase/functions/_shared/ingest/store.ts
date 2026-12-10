// Writes to Postgres through the ingest_* SQL functions (all security definer), so the service
// that runs the ingest never needs table access. Same calls as ingest/store.py.

import type { JobRecord } from "./models.ts";

export interface KnownPosting {
  key: string;
  job_url: string;
  company_name: string;
  title: string;
  city: string | null;
  province: string | null;
  is_active: boolean;
}

export interface ActivePosting {
  job_url: string;
  company_name: string;
  company_size: string | null;
}

export interface AlertRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  job_id: string;
  title: string;
  company_name: string;
  place: string;
}

export interface RunStats {
  // deno-lint-ignore no-explicit-any
  [key: string]: any;
}

/** Everything the ingest run needs from the database. Tests and dry runs use an in-memory fake. */
export interface IngestStore {
  startRun(): Promise<{ id: string; startedAt: string }>;
  finishRun(
    runId: string,
    status: string,
    counts?: { inserted?: number; updated?: number; deactivated?: number },
    stats?: RunStats,
  ): Promise<void>;
  activeAtsPostings(): Promise<ActivePosting[]>;
  describedKeys(): Promise<Set<string>>;
  knownPostings(): Promise<KnownPosting[]>;
  claimAlerts(): Promise<AlertRow[]>;
  dropPush(endpoint: string): Promise<void>;
  upsert(records: JobRecord[]): Promise<[number, number]>;
  markMissing(runStarted: string, sources: string[], skipCompanies: string[]): Promise<number>;
  deactivate(keys: string[]): Promise<number>;
  expire(): Promise<number>;
}

export const UPSERT_BATCH = 250;
export const DEACTIVATE_BATCH = 500;
// PostgREST returns at most this many rows per request unless the call is paged.
const PAGE = 1000;

// The part of a supabase-js client the store uses (`createClient(...)` satisfies it), kept
// structural so this module needs no import of the library.
interface RpcResult {
  // deno-lint-ignore no-explicit-any
  data: any;
  error: { message: string } | null;
}
interface RpcBuilder extends PromiseLike<RpcResult> {
  range(from: number, to: number): PromiseLike<RpcResult>;
}
export interface RpcClient {
  // deno-lint-ignore no-explicit-any
  rpc(fn: string, args?: Record<string, any>): RpcBuilder;
}

/** Calls the same SQL RPCs as ingest/store.py. */
export class SupabaseStore implements IngestStore {
  constructor(private db: RpcClient) {}

  // deno-lint-ignore no-explicit-any
  private async call(fn: string, args?: Record<string, any>): Promise<any> {
    const { data, error } = await this.db.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  }

  // deno-lint-ignore no-explicit-any
  private async rows(fn: string): Promise<any[]> {
    const out = [];
    for (let from = 0;; from += PAGE) {
      const { data, error } = await this.db.rpc(fn).range(from, from + PAGE - 1);
      if (error) throw new Error(`${fn}: ${error.message}`);
      out.push(...data);
      if (data.length < PAGE) return out;
    }
  }

  async startRun() {
    const [row] = await this.call("ingest_start_run");
    return { id: String(row.id), startedAt: String(row.started_at) };
  }

  async finishRun(
    runId: string,
    status: string,
    counts: { inserted?: number; updated?: number; deactivated?: number } = {},
    stats: RunStats = {},
  ) {
    await this.call("ingest_finish_run", {
      p_id: runId,
      p_status: status,
      p_inserted: counts.inserted ?? 0,
      p_updated: counts.updated ?? 0,
      p_deactivated: counts.deactivated ?? 0,
      p_stats: stats,
    });
  }

  async activeAtsPostings(): Promise<ActivePosting[]> {
    return (await this.rows("ingest_active_ats_postings")).map((r) => ({
      job_url: r.job_url, company_name: r.company_name, company_size: r.company_size,
    }));
  }

  async describedKeys(): Promise<Set<string>> {
    return new Set((await this.rows("ingest_described_keys")).map((r) => r.key as string));
  }

  async knownPostings(): Promise<KnownPosting[]> {
    return (await this.rows("ingest_known_postings")).map((r) => ({
      key: r.key, job_url: r.job_url, company_name: r.company_name, title: r.title,
      city: r.city, province: r.province, is_active: r.is_active,
    }));
  }

  async claimAlerts(): Promise<AlertRow[]> {
    return await this.call("ingest_claim_alerts");
  }

  async dropPush(endpoint: string) {
    await this.call("ingest_drop_push", { p_endpoint: endpoint });
  }

  async upsert(records: JobRecord[]): Promise<[number, number]> {
    let inserted = 0;
    let updated = 0;
    for (let i = 0; i < records.length; i += UPSERT_BATCH) {
      const [row] = await this.call("ingest_upsert_jobs", { p_jobs: records.slice(i, i + UPSERT_BATCH) });
      inserted += row.inserted;
      updated += row.updated;
    }
    return [inserted, updated];
  }

  async markMissing(runStarted: string, sources: string[], skipCompanies: string[]): Promise<number> {
    return await this.call("ingest_mark_missing", {
      p_run_started: runStarted, p_sources: sources, p_skip_companies: skipCompanies,
    });
  }

  async deactivate(keys: string[]): Promise<number> {
    let total = 0;
    for (let i = 0; i < keys.length; i += DEACTIVATE_BATCH) {
      total += await this.call("ingest_deactivate", { p_canonical: keys.slice(i, i + DEACTIVATE_BATCH) });
    }
    return total;
  }

  async expire(): Promise<number> {
    return await this.call("ingest_expire");
  }
}
