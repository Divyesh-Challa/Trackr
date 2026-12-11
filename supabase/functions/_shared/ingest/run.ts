// One ingestion pass: the port of ingest/__main__.py (collect, normalize, enrich, write).

import { type BoardConfig, boardsFromPostings, companyKey, knownDomains, knownSizes, loadBoards, mergeBoards, sizeFromOpenings } from "./boards.ts";
import { isTrackedRole } from "./classify.ts";
import { enrich, type EnrichStats } from "./enrich.ts";
import { type HttpClient, NotFound } from "./http.ts";
import { parseLocations } from "./locations.ts";
import { type Board, type JobRecord, type RawPosting, rawPosting } from "./models.ts";
import { canonicalKey, unescapeHtml, urlsplit } from "./normalize.ts";
import { pyStrip } from "./pyre.ts";
import { listingIdentityKey, normalize, toRecord } from "./pipeline.ts";
import { type PyDate, todayUtc } from "./pydt.ts";
import { FETCHERS, smartrecruitersDetail } from "./sources/ats.ts";
import { needsPlaces, placeFromDetail, WORKDAY_PLACE_MAX } from "./sources/workday.ts";

// Sources whose sweep is not the whole board, so a posting missing from it may still be open.
const PARTIAL_SOURCES = new Set(["workday", "phenom", "successfactors"]);
import { fetchList, LISTS } from "./sources/lists.ts";
import type { ActivePosting, IngestStore, KnownPosting, RunStats } from "./store.ts";

const SHORTENERS = new Set(["go.vansh.nyc", "bit.ly", "tinyurl.com", "t.co", "lnkd.in", "rb.gy"]);

const trunc = (s: string, n = 300) => s.slice(0, n);

/** False only for an open posting whose title toRecord would reject, so dropping it changes no output. */
const mayKeep = (p: RawPosting): boolean => !p.active || isTrackedRole(pyStrip(unescapeHtml(p.title)));
const repr = (e: unknown) => (e instanceof Error ? `${e.name}(${JSON.stringify(e.message)})` : String(e));

export interface CollectOptions {
  client: HttpClient;
  config: BoardConfig;
  /** Postings already in the database whose boards should keep being scanned. */
  known: { job_url: string; company_name: string; company_size?: string | null }[];
  maxBoards?: number;
  /** Skip the aggregator lists and only scan curated and known companies' boards (the 5-minute run). */
  fast?: boolean;
  /** Postings already stored: no detail fetch for them. */
  skipKeys?: Set<string>;
  today?: PyDate;
  /** Scan only the boards of companies in this shard (see shardOf), so a sweep can be split across calls. */
  shard?: { index: number; count: number };
  /** Scan exactly these boards instead of boards.yaml plus known companies (a Workday tier, say). */
  boards?: Board[];
  /** This sweep's number in its lane, for the keyword rotation of Workday and Phenom. */
  sweep?: number;
  /** A board's own sweep number, where boards are swept on their own schedules (the Workday queue). */
  sweepOf?: (b: Board) => number | undefined;
  /** At most this many Workday detail fetches for multi-site postings. Default WORKDAY_PLACE_MAX. */
  placeMax?: number;
}

/** A company's shard out of `count`: FNV-1a of its normalized name, so every board of one company lands together. */
export function shardOf(company: string, count: number): number {
  let h = 0x811c9dc5;
  for (const ch of new TextEncoder().encode(companyKey(company))) h = Math.imul(h ^ ch, 0x01000193) >>> 0;
  return h % count;
}

/** Fetch every source. */
export async function collect(opts: CollectOptions): Promise<{ postings: RawPosting[]; stats: RunStats }> {
  const { client, config } = opts;
  const today = opts.today ?? todayUtc();
  const skipKeys = opts.skipKeys ?? new Set<string>();
  const stats: RunStats = { lists: {}, boards: { ok: 0, failed: 0, not_found: 0 }, errors: [] };
  let postings: RawPosting[] = [];
  const failedCompanies = new Set<string>();
  const okSources = new Set<string>();

  const lists = opts.fast ? [] : LISTS;
  const results = await Promise.allSettled(lists.map((src) => fetchList(client, src)));
  lists.forEach((src, i) => {
    const r = results[i];
    if (r.status === "rejected") {
      stats.lists[src.name] = { error: trunc(repr(r.reason)) };
      stats.errors.push(trunc(`${src.name}: ${repr(r.reason)}`));
      return;
    }
    okSources.add(src.name);
    stats.lists[src.name] = { fetched: r.value.length };
    postings = postings.concat(r.value);
  });

  // Some lists hide employer links behind a shortener; resolve the ones we'd keep so
  // they dedupe against the real posting and reveal the company's board.
  const shortened = postings.filter((p) =>
    SHORTENERS.has(urlsplit(p.job_url).netloc) && p.active && isTrackedRole(p.title) && parseLocations(p.locations).length > 0
  );
  const resolved = await Promise.all(shortened.map((p) => client.resolve(p.job_url)));
  shortened.forEach((p, i) => (p.job_url = resolved[i]));
  stats.resolved_short_links = shortened.length;

  const known = opts.known.map((r) =>
    rawPosting({
      source: "", source_id: null, company_name: r.company_name, title: "", job_url: r.job_url, locations: [],
      company_size: r.company_size ?? null,
    })
  );
  let boards = opts.boards ??
    mergeBoards(loadBoards(config.boardsYaml), boardsFromPostings(postings), boardsFromPostings(known));
  const shard = opts.shard;
  if (shard && shard.count > 1) boards = boards.filter((b) => shardOf(b.company, shard.count) === shard.index);
  if (opts.maxBoards) boards = boards.slice(0, opts.maxBoards);
  stats.boards.total = boards.length;

  // Each board's postings are cut to the ones normalize could keep as soon as they arrive (a closed
  // posting still counts, for closures), so a sweep never holds every board's descriptions at once.
  // The board's size is read from its full count first.
  const runBoard = async (b: Board): Promise<[Board, RawPosting[], number, unknown]> => {
    try {
      const found = await FETCHERS[b.ats](client, b, { sweep: opts.sweepOf?.(b) ?? opts.sweep });
      if (b.size === null) {
        const size = sizeFromOpenings(b, found.length);
        for (const p of found) p.company_size = size;
      }
      return [b, found.filter(mayKeep), found.length, null];
    } catch (exc) { // one bad board must not sink the run
      return [b, [], 0, exc];
    }
  };

  const byAts: Record<string, number> = {};
  for (const [b, found, total, exc] of await Promise.all(boards.map(runBoard))) {
    if (exc instanceof NotFound) stats.boards.not_found += 1;
    else if (exc) {
      stats.boards.failed += 1;
      failedCompanies.add(b.company);
      stats.errors.push(trunc(`${b.ats}/${b.slug}: ${repr(exc)}`));
    } else {
      stats.boards.ok += 1;
      // A Workday or Phenom sweep sees only a keyword search's first page, and a SuccessFactors feed
      // is cut to student titles, so absence from them says nothing about whether a posting is
      // still open: never let them close postings.
      if (!PARTIAL_SOURCES.has(b.ats)) okSources.add(b.ats);
      byAts[b.ats] = (byAts[b.ats] ?? 0) + total;
      postings = postings.concat(found);
    }
  }
  stats.boards.postings_by_ats = byAts;

  // Workday names a multi-site posting only as "7 Locations"; its detail names the places. Fetched for
  // student titles not stored yet (the rest are already filtered out), a bounded number per sweep.
  const unplaced = postings.filter((p) => p.active && needsPlaces(p) && !skipKeys.has(canonicalKey(p.job_url)))
    .slice(0, opts.placeMax ?? WORKDAY_PLACE_MAX);
  if (unplaced.length) {
    const placed = await Promise.allSettled(unplaced.map((p) => placeFromDetail(client, p)));
    const failed = placed.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    stats.workday_places = { asked: unplaced.length, failed: failed.length };
    if (failed.length) stats.workday_places.error = trunc(repr(failed[0].reason));
  }

  // SmartRecruiters lists omit descriptions; fetch them only for postings we'd keep.
  const needsDetail = postings.filter((p) => p.detail_ref && !skipKeys.has(canonicalKey(p.job_url)) && toRecord(p, today));
  await Promise.allSettled(needsDetail.map((p) => smartrecruitersDetail(client, p)));

  // A known size (curated, YC headcount, or the large-employer list) beats any estimate,
  // and applies to list-sourced postings for that company too.
  const sizes = knownSizes(config);
  const domains = knownDomains(config);
  for (const p of postings) {
    const key = companyKey(p.company_name);
    p.company_size = sizes.get(key) ?? p.company_size;
    p.company_domain = p.company_domain || domains.get(key) || null;
  }

  stats.ok_sources = [...okSources].sort();
  stats.failed_companies = [...failedCompanies].sort();
  return { postings, stats };
}

/**
 * Which records the fast lane inserts. Updates, closures and list data stay with the hourly full run.
 * A role already shown under another requisition id is a repost the full run would collapse, so it
 * isn't new either.
 */
export function fastLaneFilter(stored: KnownPosting[]): (r: JobRecord) => boolean {
  const knownKeys = new Set(stored.map((r) => r.key));
  const shown = new Set(stored.filter((r) => r.is_active).map(listingIdentityKey));
  return (r) => !knownKeys.has(r.job_url_canonical) && !shown.has(listingIdentityKey(r));
}

export interface RunOptions {
  client: HttpClient;
  config: BoardConfig;
  /** Required unless dryRun. */
  store?: IngestStore;
  fast?: boolean;
  dryRun?: boolean;
  noEnrich?: boolean;
  maxBoards?: number;
  today?: PyDate;
  /** Push-alert sender (Web Push is not part of the core port); gets the store, returns stats. */
  alerts?: (store: IngestStore) => Promise<RunStats>;
  enrichBudgetS?: number;
}

export interface RunResult {
  stats: RunStats;
  status: string;
  records: JobRecord[];
  inserted: number;
  updated: number;
  deactivated: number;
}

export async function runIngest(opts: RunOptions): Promise<RunResult> {
  const { client, config, store } = opts;
  if (!opts.dryRun && !store) throw new Error("a store is required unless dryRun is set");
  let runId = "";
  let runStarted = "";
  let known: { job_url: string; company_name: string; company_size?: string | null }[] = [];
  let stored: KnownPosting[] = [];
  if (!opts.dryRun && store) {
    ({ id: runId, startedAt: runStarted } = await store.startRun());
    // Fast runs watch every company that has ever had a posting here, list-sourced ones included.
    if (opts.fast) known = stored = await store.knownPostings();
    else known = (await store.activeAtsPostings()) as ActivePosting[];
  }

  try {
    const knownKeys = new Set(stored.map((r) => r.key));
    const { postings, stats } = await collect({
      client, config, known, maxBoards: opts.maxBoards, fast: opts.fast, skipKeys: knownKeys, today: opts.today,
    });
    stats.mode = opts.fast ? "fast" : "full";
    const result = normalize(postings, opts.today);
    if (opts.fast) {
      const isNew = fastLaneFilter(stored);
      result.records = result.records.filter(isNew);
    }
    stats.kept_by_source = result.kept_by_source;
    stats.kept = result.records.length;
    stats.closed_in_lists = result.closed_keys.size;

    if (!opts.noEnrich && !opts.fast) {
      const described = store ? await store.describedKeys() : new Set<string>();
      const enriched: EnrichStats = await enrich(client, result.records, described, { budgetS: opts.enrichBudgetS });
      stats.enriched = enriched;
    }

    if (!store || opts.dryRun) {
      return { stats, status: "dry-run", records: result.records, inserted: 0, updated: 0, deactivated: 0 };
    }

    const [inserted, updated] = await store.upsert(result.records);
    stats.alerts = opts.alerts ? await opts.alerts(store) : { skipped: "alerts not wired" };
    let deactivated = 0;
    if (!opts.fast) {
      deactivated += await store.deactivate([...result.closed_keys].sort());
      deactivated += await store.markMissing(runStarted, stats.ok_sources, stats.failed_companies);
      deactivated += await store.expire();
    }
    const status = stats.errors.length ? "partial" : "succeeded";
    await store.finishRun(runId, status, { inserted, updated, deactivated }, stats);
    return { stats, status, records: result.records, inserted, updated, deactivated };
  } catch (exc) {
    if (store && !opts.dryRun) await store.finishRun(runId, "failed", {}, { fatal: trunc(repr(exc), 1000) });
    throw exc;
  }
}
