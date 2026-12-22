// The hourly full pass on Edge Functions, split into steps that each fit one worker (2 s of CPU and
// 256 MB). The queue is in the database (migration ingest_full_steps):
//   * the lists step fetches the aggregator lists, works out every board to sweep, and stages the boards
//     and list records as groups, each with an estimated cost;
//   * a board step sweeps the groups claimed for what its worker has left, then writes and alerts;
//   * the database closes the pass (list closures, the missing check, expiry) once no group is left.

import {
  type BoardConfig, boardFromUrl, boardsFromPostings, companyKey, knownDomains, knownSizes, loadBoards, mergeBoards,
} from "./boards.ts";
import { detailApiUrl, enrich, type EnrichStats } from "./enrich.ts";
import type { GetOptions, HttpClient, PostOptions } from "./http.ts";
import { parseJsonStream } from "./jsonstream.ts";
import { type Board, type JobRecord, rawPosting } from "./models.ts";
import { canonicalKey } from "./normalize.ts";
import { normalizeRecords, toRecord, toRecords } from "./pipeline.ts";
import { DAY_MS, type PyDate } from "./pydt.ts";
import { collect, collectLists } from "./run.ts";
import { LISTS } from "./sources/lists.ts";
import type { IngestStore, RunStats, WorkdayQueue } from "./store.ts";

/**
 * CPU to fetch, parse and normalize one board, from its JSON size, on Supabase's hosted workers: fitted
 * over 41 workers of two passes on 2026-12-22 as about 2 ms plus 16 ms per MB (a laptop measured
 * 9.6 ms per MB). A board never measured counts as 1 MB (the mean is 0.6).
 */
export const BOARD_CPU = { baseMs: 2, msPerMb: 16, unknownKb: 1024 };
/** Hosts paced to one request at a time hold a step longest; other boards fetch side by side. */
export const BOARD_WALL_MS: Record<string, number> = { workable: 1600, smartrecruiters: 800 };
const DEFAULT_BOARD_WALL_MS = 100;
/** CPU to merge and write one list record in a board step. */
export const RECORD_CPU_MS = 0.3;
/**
 * JSON a board step may read (KB), unless one group alone is larger. Parsed boards take about 1.6 times
 * their JSON size (the largest, 46 MB, held 76 MB parsed on 2026-12-18), so 64 MB of JSON leaves room
 * in a 256 MB worker for the runtime, the records and the writes.
 */
export const STEP_MAX_KB = 64 * 1024;

/** A board's key in ingest_board_sizes. */
export const sizeKey = (b: Pick<Board, "ats" | "slug">): string => `${b.ats.toLowerCase()}:${b.slug.toLowerCase()}`;
/** mergeBoards's key: one board, whichever list or posting named it. */
const boardKey = (b: Pick<Board, "ats" | "slug">): string => `${b.ats}\u0000${b.slug.toLowerCase()}`;

export function boardCost(b: Board, sizes: Record<string, number>): { cpu: number; wall: number; kb: number } {
  const kb = sizes[sizeKey(b)] ?? BOARD_CPU.unknownKb;
  return {
    cpu: BOARD_CPU.baseMs + (BOARD_CPU.msPerMb * kb) / 1024,
    wall: BOARD_WALL_MS[b.ats] ?? DEFAULT_BOARD_WALL_MS,
    kb,
  };
}

export interface StagedGroup {
  seq: number;
  cost_ms: number;
  wall_ms: number;
  /** The boards' JSON size (KB), which bounds a step's memory. */
  kb: number;
  boards: Board[];
  records: JobRecord[];
}

/** A list record and the URL its posting was listed under (which may name the company's board). */
export interface ListedRecord {
  record: JobRecord;
  url: string;
}

/**
 * Split the boards and list records into groups that never share a posting URL or a company name, so
 * each group merges and collapses on its own exactly as the whole pass would (see normalizeRecords). A
 * list record joins the group of the board its URL names. Groups are ordered heaviest first, and each
 * keeps its boards and records in their original order.
 */
export function planGroups(boards: Board[], listed: ListedRecord[], sizes: Record<string, number>): StagedGroup[] {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let root = x;
    while (parent.has(root) && parent.get(root) !== root) root = parent.get(root)!;
    while (x !== root) {
      const next = parent.get(x) ?? root;
      parent.set(x, root);
      x = next;
    }
    return root;
  };
  const union = (a: string, b: string) => {
    const [ra, rb] = [find(a), find(b)];
    if (ra !== rb) parent.set(rb, ra);
  };
  const companyNode = (name: string) => `c:${companyKey(name)}`;

  const byKey = new Map(boards.map((b) => [boardKey(b), b]));
  for (const { record, url } of listed) {
    const node = companyNode(record.company_name);
    union(node, `u:${record.job_url_canonical}`);
    const named = boardFromUrl(url, record.company_name);
    const b = named && byKey.get(boardKey(named));
    if (b) union(node, companyNode(b.company));
  }

  const groups = new Map<string, { boards: Board[]; records: JobRecord[]; cpu: number; wall: number; kb: number }>();
  const groupOf = (node: string) => {
    const root = find(node);
    let g = groups.get(root);
    if (!g) groups.set(root, g = { boards: [], records: [], cpu: 0, wall: 0, kb: 0 });
    return g;
  };
  for (const b of boards) {
    const g = groupOf(companyNode(b.company));
    const cost = boardCost(b, sizes);
    g.boards.push(b);
    g.cpu += cost.cpu;
    g.wall += cost.wall;
    g.kb += cost.kb;
  }
  for (const { record } of listed) {
    const g = groupOf(companyNode(record.company_name));
    g.records.push(record);
    g.cpu += RECORD_CPU_MS;
  }

  return [...groups.values()]
    .sort((a, b) => b.cpu - a.cpu)
    .map((g, seq) => ({
      seq, cost_ms: Math.ceil(g.cpu), wall_ms: Math.ceil(g.wall), kb: Math.ceil(g.kb), boards: g.boards,
      records: g.records,
    }));
}

/**
 * Counts what a board's fetcher reads (bytes of JSON, characters of text), which sizes its next sweep.
 * JSON is parsed as it streams in, so a step's memory holds the parsed boards but never their text.
 */
export class SizedClient implements HttpClient {
  size = 0;
  constructor(private inner: HttpClient) {}
  // deno-lint-ignore no-explicit-any
  async getJson(url: string, opts?: GetOptions): Promise<any> {
    if (!this.inner.getStream) return JSON.parse(await this.getText(url, opts));
    const { value, bytes } = await parseJsonStream(await this.inner.getStream(url, opts));
    this.size += bytes;
    return value;
  }
  async getText(url: string, opts?: GetOptions): Promise<string> {
    const text = await this.inner.getText(url, opts);
    this.size += text.length;
    return text;
  }
  // deno-lint-ignore no-explicit-any
  postJson(url: string, body: unknown, opts?: PostOptions): Promise<any> {
    return this.inner.postJson(url, body, opts);
  }
  resolve(url: string): Promise<string> {
    return this.inner.resolve(url);
  }
}

export interface ListsStep {
  step: "lists";
  pass: string;
  run_id: string;
  pass_started_at: string;
  /** KB by sizeKey. */
  sizes: Record<string, number>;
  /** Short link to where it leads. */
  links: Record<string, string>;
}

export interface BoardsStep {
  step: "boards";
  pass: string;
  run_id: string;
  pass_started_at: string;
  groups: { seq: number; cost_ms: number; boards: Board[]; records: JobRecord[] }[];
}

export type FullStep = ListsStep | BoardsStep;

/** The full pass's queue: steps claimed and written through the ingest_full_* SQL functions. */
export interface FullQueue {
  /**
   * The next step that fits, or null when none is ready. A fresh worker (one that has run no step) gets
   * the lists step, or at least one group even if it is over the budget.
   */
  fullNext(budgetMs: number, wallMs: number, maxKb: number, fresh: boolean, leaseS: number): Promise<FullStep | null>;
  fullStage(
    runId: string, status: string, stats: RunStats, listsOk: string[], closedKeys: string[], groups: StagedGroup[],
    links: Record<string, string>,
  ): Promise<void>;
  fullDone(
    runId: string, status: string, counts: { inserted: number; updated: number; deactivated: number }, stats: RunStats,
    sizes: Record<string, number>,
  ): Promise<void>;
  /** The Workday lease alone, without claiming tenants; release it with workdayRelease. */
  workdayLeaseTake(leaseS: number): Promise<boolean>;
  /** Which of these canonical keys already have a stored description. */
  describedAmong(keys: string[]): Promise<Set<string>>;
}

export type FullStore = IngestStore & Pick<WorkdayQueue, "workdayRelease"> & FullQueue;

const trunc = (s: string, n = 300) => s.slice(0, n);
const repr = (e: unknown) => (e instanceof Error ? `${e.name}(${JSON.stringify(e.message)})` : String(e));
/** The pass's UTC date: every step judges terms against the day the pass started, as one run would. */
const passDay = (startedAt: string): PyDate => Math.floor(Date.parse(startedAt) / DAY_MS);

export interface ListsStepOptions {
  client: HttpClient;
  config: BoardConfig;
  store: FullStore;
  step: ListsStep;
  /** Short links not resolved before that this step may request. Default: all. */
  maxResolve?: number;
}

export interface StepResult {
  runId: string;
  status: string;
  stats: RunStats;
  records?: JobRecord[];
  groups?: StagedGroup[];
}

/** Fetch the lists, work out every board to sweep and stage them as groups for the board steps. */
export async function runFullLists(opts: ListsStepOptions): Promise<StepResult> {
  const { client, config, store, step } = opts;
  const stats: RunStats = { mode: "full-step", lane: "full", step: "lists", pass: step.pass, lists: {}, errors: [] };
  try {
    const today = passDay(step.pass_started_at);
    const lists = await collectLists(client, LISTS, stats, step.links, opts.maxResolve);
    const known = (await store.activeAtsPostings()).map((r) =>
      rawPosting({
        source: "", source_id: null, company_name: r.company_name, title: "", job_url: r.job_url, locations: [],
        company_size: r.company_size ?? null,
      })
    );
    // Board names come from the postings as listed, before toRecord cleans them, as in collect.
    const boards = mergeBoards(loadBoards(config.boardsYaml), boardsFromPostings(lists.postings), boardsFromPostings(known));

    const sizes = knownSizes(config);
    const domains = knownDomains(config);
    const listed: ListedRecord[] = [];
    const closed = new Set<string>();
    // A company with a posting held back behind an unresolved short link may list this same role open
    // there, so no list closes its postings this pass: another list's closed mark would close a role the
    // held link still lists open, since no step sees it.
    const held = new Set(lists.held.map(companyKey));
    for (const p of lists.postings) {
      const key = companyKey(p.company_name);
      p.company_size = sizes.get(key) ?? p.company_size;
      p.company_domain = p.company_domain || domains.get(key) || null;
      if (!p.active) {
        if (p.job_url && !held.has(key)) closed.add(canonicalKey(p.job_url));
        continue;
      }
      const record = toRecord(p, today);
      if (record) listed.push({ record, url: p.job_url });
    }
    // A posting a board still lists stays open: the close step skips keys a board step saw this pass.
    const open = new Set(listed.map((l) => l.record.job_url_canonical));
    const closedKeys = [...closed].filter((k) => !open.has(k)).sort();

    const groups = planGroups(boards, listed, step.sizes);
    stats.boards = { total: boards.length, known: known.length };
    stats.groups = groups.length;
    stats.listed = listed.length;
    stats.est_ms = groups.reduce((n, g) => n + g.cost_ms, 0);
    stats.closed_in_lists = closedKeys.length;
    stats.ok_sources = [...lists.okSources].sort();
    // Postings held back until their short link is resolved were not seen: spare their companies from
    // this pass's missing check, as a failed board's are.
    stats.failed_companies = lists.held;
    const status = stats.errors.length ? "partial" : "succeeded";
    await store.fullStage(step.run_id, status, stats, stats.ok_sources, closedKeys, groups, lists.resolved);
    return { runId: step.run_id, status, stats, groups };
  } catch (exc) {
    await store.finishRun(step.run_id, "failed", {}, { ...stats, fatal: trunc(repr(exc), 1000) });
    throw exc;
  }
}

export interface BoardsStepOptions {
  client: HttpClient;
  config: BoardConfig;
  store: FullStore;
  step: BoardsStep;
  /** Seconds this step may spend fetching descriptions (callback evaluated right before it starts). */
  enrichBudgetS: number | (() => number);
  /** At most this many description fetches. */
  enrichMax: number;
  alerts?: (store: IngestStore) => Promise<RunStats>;
  discord?: () => Promise<RunStats>;
}

const isWorkdayApi = (api: string): boolean => {
  const host = new URL(api).host;
  return host.endsWith(".myworkdayjobs.com") || host.endsWith(".myworkdaysite.com");
};

/** Sweep the claimed groups' boards, merge them with their list records, and write them. */
export async function runFullBoards(opts: BoardsStepOptions): Promise<StepResult> {
  const { client, config, store, step } = opts;
  const stats: RunStats = { mode: "full-step", lane: "full", step: "boards", pass: step.pass, errors: [] };
  try {
    const today = passDay(step.pass_started_at);
    const boards = step.groups.flatMap((g) => g.boards);
    const sized = new Map<string, SizedClient>();
    const swept = await collect({
      client, config, known: [], fast: true, boards, today,
      clientFor: (b) => {
        const c = new SizedClient(client);
        sized.set(sizeKey(b), c);
        return c;
      },
    });
    Object.assign(stats, swept.stats, { mode: "full-step", lane: "full", step: "boards", pass: step.pass });
    delete stats.lists;
    delete stats.resolved_short_links;
    stats.groups = step.groups.map((g) => g.seq);
    stats.est_ms = step.groups.reduce((n, g) => n + g.cost_ms, 0);

    // Each group's list records come before its boards' postings, the order one whole pass reads them in.
    const fromBoards = toRecords(swept.postings, today);
    const result = normalizeRecords(step.groups.flatMap((g) => g.records).concat(fromBoards.records), fromBoards.closed);
    stats.kept_by_source = result.kept_by_source;
    stats.kept = result.records.length;

    stats.enriched = await enrichStep(opts, result.records);

    const [inserted, updated] = await store.upsert(result.records);
    stats.alerts = opts.alerts ? await opts.alerts(store) : { skipped: "alerts not wired" };
    if (opts.discord) stats.discord = await opts.discord().catch((e) => ({ failed: trunc(repr(e), 200) }));
    const deactivated = result.closed_keys.size ? await store.deactivate([...result.closed_keys].sort()) : 0;

    const sizes: Record<string, number> = {};
    for (const [key, c] of sized) if (c.size > 0) sizes[key] = Math.ceil(c.size / 1024);
    const status = stats.errors.length ? "partial" : "succeeded";
    await store.fullDone(step.run_id, status, { inserted, updated, deactivated }, stats, sizes);
    return { runId: step.run_id, status, stats, records: result.records };
  } catch (exc) {
    await store.finishRun(step.run_id, "failed", {}, { ...stats, fatal: trunc(repr(exc), 1000) });
    throw exc;
  }
}

/**
 * Fill a few missing descriptions. Workday rate-limits every caller from one address together, so its
 * detail pages are fetched only while this step holds the Workday lease; otherwise a later step does it.
 */
async function enrichStep(opts: BoardsStepOptions, records: JobRecord[]): Promise<EnrichStats & { workday?: string }> {
  const { client, store } = opts;
  const wanted = records.filter((r) => !r.description_md && detailApiUrl(r.job_url));
  if (!wanted.length) return { filled: 0 };
  const budgetS = typeof opts.enrichBudgetS === "function" ? opts.enrichBudgetS() : opts.enrichBudgetS;
  if (budgetS <= 0) return { filled: 0, deferred: wanted.length };
  const described = await store.describedAmong(wanted.map((r) => r.job_url_canonical));
  const workday = wanted.some((r) => !described.has(r.job_url_canonical) && isWorkdayApi(detailApiUrl(r.job_url)!));
  const leased = workday && await store.workdayLeaseTake(Math.ceil(budgetS) + 5);
  try {
    const stats: EnrichStats & { workday?: string } = await enrich(client, records, described, {
      budgetS, max: opts.enrichMax, allow: leased ? undefined : (api) => !isWorkdayApi(api),
    });
    if (workday && !leased) stats.workday = "lease held by the Workday lane";
    return stats;
  } finally {
    if (leased) await store.workdayRelease();
  }
}
