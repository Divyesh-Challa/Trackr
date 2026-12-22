// Writes to Postgres through the ingest_* SQL functions (all security definer), so the service
// that runs the ingest never needs table access. Same calls as ingest/store.py.

import type { DiscordRole, DiscordStore } from "./discord.ts";
import type { FullQueue, FullStep, StagedGroup } from "./full.ts";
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

/** A Workday tenant the queue knows: its board slug, tier and how often the tier is swept. */
export interface WorkdayTenant {
  slug: string;
  tier: string;
  period_min: number;
  /** Requests one sweep of it takes. */
  cost: number;
}

/** A tenant claimed for this call, and how many sweeps it has had (its keyword rotation). */
export interface WorkdayClaim {
  slug: string;
  sweeps: number;
}

/** A Workday-lane posting due a check of its own page. */
export interface PageDue {
  job_id: string;
  job_url: string;
}

/** A page check's answer: true the page is there, false Workday says it is gone, null no answer. */
export interface PageChecked {
  job_id: string;
  found: boolean | null;
}

/** The Workday queue: one call at a time holds the lease and sweeps the most overdue tenants. */
export interface WorkdayQueue {
  /** The most overdue tenants whose costs fit `budget`; nothing when another call holds the lease or none is due. */
  workdayClaim(tenants: WorkdayTenant[], budget: number, leaseS: number): Promise<WorkdayClaim[]>;
  workdayRelease(): Promise<void>;
  /** Up to `max` postings due a page check, each pushed back `periodMin`; nothing unless the lease is held. */
  workdayPagesDue(max: number, periodMin: number): Promise<PageDue[]>;
  /** Records page checks: a miss or no answer is checked again `retryMin` later. Returns how many a second miss closed. */
  workdayPagesChecked(results: PageChecked[], retryMin: number): Promise<number>;
}

export interface RunStats {
  // deno-lint-ignore no-explicit-any
  [key: string]: any;
}

/** Everything the ingest run needs from the database. Tests and dry runs use an in-memory fake. */
export interface IngestStore {
  startRun(stats?: RunStats): Promise<{ id: string; startedAt: string }>;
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

// Each call runs under the API's 8 s statement timeout. Production's ingest_upsert_jobs spends about
// 20 ms per row and up to 80 ms (measured 2026-12-22), so 50 rows take about 1 s and 4 s at worst.
export const UPSERT_BATCH = 50;
export const DEACTIVATE_BATCH = 500;
// PostgREST returns at most 1,000 rows per request, so row-returning calls are paged below that.
export const PAGE = 1000;
// Postings one alert claim takes; its rows are these times their matching subscriptions.
export const ALERT_CLAIM_JOBS = 50;

// The part of a supabase-js client the store uses (`createClient(...)` satisfies it), kept
// structural so this module needs no import of the library.
interface RpcResult {
  // deno-lint-ignore no-explicit-any
  data: any;
  error: { message: string } | null;
}
export interface RpcClient {
  // deno-lint-ignore no-explicit-any
  rpc(fn: string, args?: Record<string, any>): PromiseLike<RpcResult>;
}

/** Calls the same SQL RPCs as ingest/store.py. */
export class SupabaseStore implements IngestStore, WorkdayQueue, DiscordStore, FullQueue {
  constructor(private db: RpcClient) {}

  // deno-lint-ignore no-explicit-any
  private async call(fn: string, args?: Record<string, any>): Promise<any> {
    const { data, error } = await this.db.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  }

  /**
   * Every row of a key-ordered ingest function, a page at a time. The cursor is the last key read, so
   * rows inserted or deleted between pages can't shift later pages into repeats or gaps.
   */
  // deno-lint-ignore no-explicit-any
  private async rows(fn: string): Promise<any[]> {
    const out = [];
    let after: string | null = null;
    for (;;) {
      const data = await this.call(fn, { p_after: after, p_limit: PAGE });
      out.push(...data);
      if (data.length < PAGE) return out;
      after = data[data.length - 1].key;
    }
  }

  async startRun(stats?: RunStats) {
    const [row] = await this.call("ingest_start_run", stats ? { p_stats: stats } : undefined);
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

  /** Claims as a side effect, so it is one bounded call, never paged. */
  async claimAlerts(): Promise<AlertRow[]> {
    return await this.call("ingest_claim_alerts", { p_max_jobs: ALERT_CLAIM_JOBS });
  }

  /** Claims as a side effect: at most `max` roles, and none inside the 5-minute window. */
  async claimDiscordRoles(max: number): Promise<DiscordRole[]> {
    return (await this.call("ingest_claim_discord", { p_max_jobs: max })) ?? [];
  }

  async deferDiscordRoles(jobIds: string[], retryAfterS: number): Promise<void> {
    await this.call("ingest_defer_discord", { p_job_ids: jobIds, p_retry_after_s: retryAfterS });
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

  async workdayClaim(tenants: WorkdayTenant[], budget: number, leaseS: number): Promise<WorkdayClaim[]> {
    const rows = await this.call("ingest_workday_claim", { p_tenants: tenants, p_budget: budget, p_lease_s: leaseS });
    return (rows ?? []).map((r: WorkdayClaim) => ({ slug: r.slug, sweeps: Number(r.sweeps) }));
  }

  async workdayRelease(): Promise<void> {
    await this.call("ingest_workday_release");
  }

  async workdayPagesDue(max: number, periodMin: number): Promise<PageDue[]> {
    const rows = await this.call("ingest_workday_pages_due", { p_max: max, p_period_min: periodMin });
    return (rows ?? []).map((r: PageDue) => ({ job_id: String(r.job_id), job_url: r.job_url }));
  }

  async workdayPagesChecked(results: PageChecked[], retryMin: number): Promise<number> {
    if (!results.length) return 0;
    return Number(await this.call("ingest_workday_pages_checked", { p_results: results, p_retry_min: retryMin }));
  }

  async workdayLeaseTake(leaseS: number): Promise<boolean> {
    return Boolean(await this.call("ingest_workday_lease_take", { p_lease_s: leaseS }));
  }

  async fullNext(budgetMs: number, wallMs: number, maxKb: number, fresh: boolean, leaseS: number): Promise<FullStep | null> {
    return (await this.call("ingest_full_next", {
      p_budget_ms: Math.floor(budgetMs), p_wall_ms: Math.floor(wallMs), p_max_kb: Math.floor(maxKb), p_fresh: fresh,
      p_lease_s: Math.ceil(leaseS),
    })) ?? null;
  }

  async fullStage(
    runId: string, status: string, stats: RunStats, listsOk: string[], closedKeys: string[], groups: StagedGroup[],
    links: Record<string, string>,
  ): Promise<void> {
    await this.call("ingest_full_stage", {
      p_run: runId, p_status: status, p_stats: stats, p_lists_ok: listsOk, p_closed_keys: closedKeys,
      p_groups: groups, p_links: links,
    });
  }

  async fullDone(
    runId: string, status: string, counts: { inserted: number; updated: number; deactivated: number }, stats: RunStats,
    sizes: Record<string, number>,
  ): Promise<void> {
    await this.call("ingest_full_done", {
      p_run: runId, p_status: status, p_inserted: counts.inserted, p_updated: counts.updated,
      p_deactivated: counts.deactivated, p_stats: stats, p_sizes: sizes,
    });
  }

  async describedAmong(keys: string[]): Promise<Set<string>> {
    const rows = await this.call("ingest_described_among", { p_keys: keys });
    return new Set((rows ?? []).map((r: { key: string }) => r.key));
  }
}
