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
import { needsPlaces, pageFound, placeFromDetail, tierQueries, WORKDAY_PLACE_MAX } from "./sources/workday.ts";

// Sources whose sweep is not the whole board, so a posting missing from it may still be open.
const PARTIAL_SOURCES = new Set(["workday", "phenom", "successfactors"]);
import { fetchList, LISTS } from "./sources/lists.ts";
import type { ActivePosting, IngestStore, KnownPosting, PageChecked, RunStats, WorkdayQueue } from "./store.ts";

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
  /** The client one board's fetcher uses (to measure each board's size, say). Default `client`. */
  clientFor?: (b: Board) => HttpClient;
}

/** A company's shard out of `count`: FNV-1a of its normalized name, so every board of one company lands together. */
export function shardOf(company: string, count: number): number {
  let h = 0x811c9dc5;
  for (const ch of new TextEncoder().encode(companyKey(company))) h = Math.imul(h ^ ch, 0x01000193) >>> 0;
  return h % count;
}

export interface ListsResult {
  postings: RawPosting[];
  okSources: string[];
  /** Short links this call resolved over the network (not from `cached`). */
  resolved: Record<string, string>;
  /** Companies of postings left out because their short link was over `maxResolve`. */
  held: string[];
}

/**
 * Fetch the aggregator lists into `stats`. Some lists hide employer links behind a shortener; the ones
 * we'd keep are resolved so they dedupe against the real posting and reveal the company's board.
 * `cached` holds earlier resolutions, which skip the request; at most `maxResolve` others are requested
 * (each costs CPU for its TLS handshakes). A posting over that is left out until a later call resolves
 * it, rather than stored under its short link beside the real posting, and its company is named in `held`.
 */
export async function collectLists(
  client: HttpClient,
  lists: typeof LISTS,
  stats: RunStats,
  cached: Record<string, string> = {},
  maxResolve = Infinity,
): Promise<ListsResult> {
  stats.lists ??= {};
  stats.errors ??= [];
  let postings: RawPosting[] = [];
  const okSources: string[] = [];
  const results = await Promise.allSettled(lists.map((src) => fetchList(client, src)));
  lists.forEach((src, i) => {
    const r = results[i];
    if (r.status === "rejected") {
      stats.lists[src.name] = { error: trunc(repr(r.reason)) };
      stats.errors.push(trunc(`${src.name}: ${repr(r.reason)}`));
      return;
    }
    okSources.push(src.name);
    stats.lists[src.name] = { fetched: r.value.length };
    postings = postings.concat(r.value);
  });

  const shortened = postings.filter((p) =>
    p.active && SHORTENERS.has(urlsplit(p.job_url).netloc) && isTrackedRole(p.title) && parseLocations(p.locations).length > 0
  );
  const resolved: Record<string, string> = {};
  const held = new Set<RawPosting>();
  let fromCache = 0;
  let asked = 0;
  await Promise.all(shortened.map(async (p) => {
    const short = p.job_url;
    if (Object.hasOwn(cached, short)) {
      fromCache += 1;
      p.job_url = cached[short];
      return;
    }
    if (asked >= maxResolve) {
      held.add(p);
      return;
    }
    asked += 1;
    p.job_url = await client.resolve(short);
    // A failed resolution returns its input; it is tried again next time rather than cached.
    if (p.job_url !== short) resolved[short] = p.job_url;
  }));
  stats.resolved_short_links = shortened.length;
  if (fromCache) stats.cached_short_links = fromCache;
  if (held.size) {
    stats.held_short_links = held.size;
    postings = postings.filter((p) => !held.has(p));
  }
  return { postings, okSources, resolved, held: [...new Set([...held].map((p) => p.company_name))].sort() };
}

/** Fetch every source. */
export async function collect(opts: CollectOptions): Promise<{ postings: RawPosting[]; stats: RunStats }> {
  const { client, config } = opts;
  const today = opts.today ?? todayUtc();
  const skipKeys = opts.skipKeys ?? new Set<string>();
  const stats: RunStats = { lists: {}, boards: { ok: 0, failed: 0, not_found: 0 }, errors: [] };
  const failedCompanies = new Set<string>();
  const okSources = new Set<string>();

  const lists = await collectLists(client, opts.fast ? [] : LISTS, stats);
  let postings: RawPosting[] = lists.postings;
  for (const name of lists.okSources) okSources.add(name);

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
      const found = await FETCHERS[b.ats](opts.clientFor?.(b) ?? client, b, { sweep: opts.sweepOf?.(b) ?? opts.sweep });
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
 * Which records the fast lane inserts. Updates, closures and list data stay with the hourly full run,
 * except that the Workday lane closes its own postings by checking their pages (checkWorkdayPages).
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
  /** Push-alert sender; gets the store, returns stats. */
  alerts?: (store: IngestStore) => Promise<RunStats>;
  /** Posts newly found roles to Discord after the upsert. Its failure never fails the run. */
  discord?: () => Promise<RunStats>;
  /** Enrichment time budget in seconds (number or callback evaluated right before enrichment). */
  enrichBudgetS?: number | (() => number);
  /** Scan only this shard of company boards (see shardOf). */
  shard?: { index: number; count: number };
  /** Scan exactly these boards instead of boards.yaml plus known companies (e.g. claimed Workday tenants). */
  boards?: Board[];
  /** Per-board sweep number for queued lanes (Workday). */
  sweepOf?: (b: Board) => number | undefined;
  /** Max Workday multi-site detail fetches in this run. */
  placeMax?: number;
  /** Edge lane name recorded on ingest_runs.stats at start and finish (e.g. "boards", "workday", "full"). */
  lane?: string;
  /** Override stats.mode (default: "fast" when fast is true, else "full"). */
  mode?: string;
  /** Closes postings whose own page is gone (the Workday lane's page checks), after this run's writes. */
  checkPages?: () => Promise<PageCheckStats>;
}

export interface RunResult {
  runId: string;
  stats: RunStats;
  status: string;
  records: JobRecord[];
  inserted: number;
  updated: number;
  deactivated: number;
}

/** Parse WORKER_LIFE_MS (150_000 Free, 400_000 Pro); falls back when unset or invalid. */
export function workerLifeMs(raw: string | undefined, fallback = 150_000): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 30_000) return fallback;
  return Math.floor(parsed);
}

export async function runIngest(opts: RunOptions): Promise<RunResult> {
  const { client, config, store } = opts;
  if (!opts.dryRun && !store) throw new Error("a store is required unless dryRun is set");
  const mode = opts.mode ?? (opts.fast ? "fast" : "full");
  const startStats: RunStats = { mode };
  if (opts.lane) startStats.lane = opts.lane;
  if (opts.shard) startStats.shard = `${opts.shard.index}/${opts.shard.count}`;
  let runId = "";
  let runStarted = "";
  let known: { job_url: string; company_name: string; company_size?: string | null }[] = [];
  let stored: KnownPosting[] = [];
  if (!opts.dryRun && store) {
    ({ id: runId, startedAt: runStarted } = await store.startRun(startStats));
  }

  try {
    if (!opts.dryRun && store) {
      // Fast runs watch every company that has ever had a posting here, list-sourced ones included.
      if (opts.fast) known = stored = await store.knownPostings();
      else known = (await store.activeAtsPostings()) as ActivePosting[];
    }
    const knownKeys = new Set(stored.map((r) => r.key));
    const { postings, stats } = await collect({
      client, config, known, maxBoards: opts.maxBoards, fast: opts.fast, skipKeys: knownKeys, today: opts.today,
      shard: opts.shard, boards: opts.boards, sweepOf: opts.sweepOf, placeMax: opts.placeMax,
    });
    stats.mode = mode;
    if (opts.lane) stats.lane = opts.lane;
    if (opts.shard) stats.shard = `${opts.shard.index}/${opts.shard.count}`;
    const result = normalize(postings, opts.today);
    if (opts.fast) {
      const isNew = fastLaneFilter(stored);
      result.records = result.records.filter(isNew);
    }
    stats.kept_by_source = result.kept_by_source;
    stats.kept = result.records.length;
    stats.closed_in_lists = result.closed_keys.size;

    if (!opts.noEnrich && !opts.fast) {
      const budgetS = typeof opts.enrichBudgetS === "function" ? opts.enrichBudgetS() : opts.enrichBudgetS;
      if (budgetS !== undefined && budgetS <= 0) {
        stats.enriched = { filled: 0, deferred: result.records.length };
      } else {
        const described = store ? await store.describedKeys() : new Set<string>();
        const enriched: EnrichStats = await enrich(client, result.records, described, { budgetS });
        stats.enriched = enriched;
      }
    }

    if (!store || opts.dryRun) {
      return { runId, stats, status: "dry-run", records: result.records, inserted: 0, updated: 0, deactivated: 0 };
    }

    const [inserted, updated] = await store.upsert(result.records);
    stats.alerts = opts.alerts ? await opts.alerts(store) : { skipped: "alerts not wired" };
    if (opts.discord) {
      stats.discord = await opts.discord().catch((e) => ({ failed: trunc(repr(e), 200) }));
    }
    let deactivated = 0;
    if (opts.checkPages) {
      const pages = await opts.checkPages();
      stats.page_checks = pages;
      deactivated += pages.closed;
    }
    if (!opts.fast) {
      deactivated += await store.deactivate([...result.closed_keys].sort());
      deactivated += await store.markMissing(runStarted, stats.ok_sources, stats.failed_companies);
      deactivated += await store.expire();
    }
    const status = stats.errors.length ? "partial" : "succeeded";
    await store.finishRun(runId, status, { inserted, updated, deactivated }, stats);
    return { runId, stats, status, records: result.records, inserted, updated, deactivated };
  } catch (exc) {
    if (store && !opts.dryRun) {
      await store.finishRun(runId, "failed", {}, { ...startStats, fatal: trunc(repr(exc), 1000) });
    }
    throw exc;
  }
}

/** Minutes between sweeps of one Workday tenant, by tier. */
export const WORKDAY_PERIOD_MIN: Record<string, number> = { hot: 5, warm: 15, cold: 60 };

/**
 * Workday rate-limits every tenant together by the caller's address, and all Edge Function calls share
 * one, so only one call sweeps at a time, paced at one request per 2 s (about 4 s a request on hosted with
 * the response). A call claims as many requests as fit its time budget: hot tenants cost 1 search, the
 * rest 2, and 2 requests are kept for detail fetches. The tiers need about 530 requests an hour. Of what
 * the searches leave, up to `pages` requests check postings' own pages (WORKDAY_PAGES).
 */
export const WORKDAY_LANE = { requestMs: 4_000, places: 2, pages: 2 };

/**
 * Each Workday-lane posting's own page is checked a day after it was first seen and then daily: a Workday
 * search shows only its first page, so a posting missing from it may still be open, and the page is the
 * only sure sign. A page Workday says is gone is checked again `retryMin` later, and the second miss in a
 * row closes the posting. 300 postings need about 13 requests an hour; the tiers leave over 300 free.
 */
export const WORKDAY_PAGES = { periodMin: 24 * 60, retryMin: 60 };

export interface PageCheckStats {
  asked: number;
  open: number;
  gone: number;
  no_answer: number;
  closed: number;
}

/** Check the pages of up to `max` Workday postings that are due, and close those gone twice in a row. */
export async function checkWorkdayPages(client: HttpClient, store: WorkdayQueue, max: number): Promise<PageCheckStats> {
  const due = await store.workdayPagesDue(max, WORKDAY_PAGES.periodMin);
  const answers = await Promise.all(due.map((p) => pageFound(client, p.job_url)));
  const results: PageChecked[] = [];
  due.forEach((p, i) => {
    const found = answers[i];
    if (found !== undefined) results.push({ job_id: p.job_id, found });
  });
  const closed = await store.workdayPagesChecked(results, WORKDAY_PAGES.retryMin);
  return {
    asked: due.length,
    open: answers.filter((a) => a === true).length,
    gone: answers.filter((a) => a === false).length,
    no_answer: answers.filter((a) => a === null).length,
    closed,
  };
}

/** Searches a tenant of this tier costs per sweep. */
export const workdayCost = (tier: string): number => tierQueries(tier, 0).length;

export interface WorkdayIngestOptions {
  client: HttpClient;
  config: BoardConfig;
  store: IngestStore & WorkdayQueue;
  /** Every Workday tenant; those without a known tier are never swept. */
  tenants: Board[];
  /** How long this call may run. The lease is held that long, so a killed call frees it when it would have ended. */
  budgetMs: number;
  today?: PyDate;
  placeMax?: number;
  alerts?: (store: IngestStore) => Promise<RunStats>;
  discord?: () => Promise<RunStats>;
}

/** Claim the most overdue Workday tenants that fit the budget and ingest them live. Null when nothing was claimed. */
export async function runWorkdayIngest(opts: WorkdayIngestOptions): Promise<RunResult | null> {
  const { store } = opts;
  const places = opts.placeMax ?? WORKDAY_LANE.places;
  const requests = Math.floor(opts.budgetMs / WORKDAY_LANE.requestMs) - places;
  if (requests < 1) return null;
  const queued = opts.tenants.filter((b) => Object.hasOwn(WORKDAY_PERIOD_MIN, b.tier ?? ""));
  const claims = await store.workdayClaim(
    queued.map((b) => ({ slug: b.slug, tier: b.tier!, period_min: WORKDAY_PERIOD_MIN[b.tier!], cost: workdayCost(b.tier!) })),
    requests, Math.ceil(opts.budgetMs / 1000),
  );
  if (!claims.length) return null;
  try {
    const sweeps = new Map(claims.map((c) => [c.slug, c.sweeps]));
    const claimed = queued.filter((b) => sweeps.has(b.slug));
    const pages = Math.min(WORKDAY_LANE.pages, requests - claimed.reduce((n, b) => n + workdayCost(b.tier!), 0));
    return await runIngest({
      client: opts.client,
      config: opts.config,
      store,
      fast: true,
      mode: "workday",
      lane: "workday",
      boards: claimed,
      sweepOf: (b) => sweeps.get(b.slug),
      placeMax: places,
      today: opts.today,
      alerts: opts.alerts,
      discord: opts.discord,
      checkPages: pages > 0 ? () => checkWorkdayPages(opts.client, store, pages) : undefined,
    });
  } finally {
    await store.workdayRelease();
  }
}
