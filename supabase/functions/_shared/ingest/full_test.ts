// The hourly full pass split into Edge-sized steps must write what one whole pass writes: the same
// records, the same closures and the same missing-check inputs. The fixtures are real list and board
// responses recorded for the Python parity check.

import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  type BoardsStep, type FullStep, type FullStore, type ListsStep, planGroups, runFullBoards, runFullLists,
  type StagedGroup,
} from "./full.ts";
import { companyKey } from "./boards.ts";
import { type GetOptions, type HttpClient, NotFound } from "./http.ts";
import { board, type Board, type JobRecord, rawPosting } from "./models.ts";
import { canonicalKey } from "./normalize.ts";
import { toRecord } from "./pipeline.ts";
import { dateOf } from "./pydt.ts";
import { collectLists, runIngest } from "./run.ts";
import { LISTS } from "./sources/lists.ts";
import type { ActivePosting, AlertRow, KnownPosting, RunStats } from "./store.ts";

// deno-lint-ignore no-explicit-any
type Json = any;

const FIX = new URL("../../../../scripts/ingest-parity/fixtures/", import.meta.url);
const TODAY = dateOf(2026, 12, 10);
const PASS_STARTED = "2026-12-10T15:00:00.000000+00:00";

/** Serves the recorded responses by URL plus sorted params, as the parity harness records them. */
class FixtureClient implements HttpClient {
  constructor(private responses: Record<string, Json>) {}
  private lookup(url: string, opts?: GetOptions): Json {
    let key = url;
    if (opts?.params && Object.keys(opts.params).length) {
      key += "?" + Object.entries(opts.params).map(([k, v]) => `${k}=${v}`).sort().join("&");
    }
    if (!(key in this.responses)) throw new NotFound(key);
    return this.responses[key];
  }
  getJson(url: string, opts?: GetOptions) {
    return Promise.resolve(structuredClone(this.lookup(url, opts)));
  }
  getText(url: string, opts?: GetOptions) {
    const r = this.lookup(url, opts);
    return Promise.resolve(typeof r === "string" ? r : JSON.stringify(r));
  }
  /** The body in 1,000-byte pieces, so escapes, characters and elements fall across them as on a network. */
  async getStream(url: string, opts?: GetOptions) {
    const bytes = new TextEncoder().encode(await this.getText(url, opts));
    return new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < bytes.length; i += 1000) c.enqueue(bytes.slice(i, i + 1000));
        c.close();
      },
    });
  }
  postJson(): Promise<Json> {
    return Promise.reject(new Error("no POST is recorded"));
  }
  resolve(url: string) {
    return Promise.resolve(url);
  }
}

async function fixtures(): Promise<{ client: FixtureClient; boards: Board[] }> {
  const responses: Record<string, Json> = {};
  const boards: Board[] = [];
  const names: string[] = [];
  for await (const e of Deno.readDir(new URL("ats/", FIX))) names.push(e.name);
  for (const name of names.sort()) {
    const fx = JSON.parse(await Deno.readTextFile(new URL(`ats/${name}`, FIX)));
    boards.push(fx.board);
    Object.assign(responses, fx.responses);
  }
  for (const src of LISTS) {
    const file = src.format === "simplify-json" ? `lists/${src.name}.json` : `lists/${src.name}.md.txt`;
    const text = await Deno.readTextFile(new URL(file, FIX));
    responses[src.url] = src.format === "simplify-json" ? JSON.parse(text) : text;
  }
  return { client: new FixtureClient(responses), boards };
}

const boardsYaml = (boards: Board[]) =>
  "boards:\n" + boards.map((b) =>
    `- company: ${JSON.stringify(b.company)}\n  ats: ${b.ats}\n  slug: ${JSON.stringify(b.slug)}\n` +
    (b.size ? `  size: ${b.size}\n` : "") + (b.domain ? `  domain: ${b.domain}\n` : "")
  ).join("");

/** What the database would hold: JSON in, JSON out. */
const roundTrip = <T>(x: T): T => JSON.parse(JSON.stringify(x));

class FakeFullStore implements FullStore {
  upserted: JobRecord[] = [];
  deactivated: string[] = [];
  finished: { id: string; status: string; stats: RunStats }[] = [];
  missing: { sources: string[]; skip: string[] } | null = null;
  staged: { stats: RunStats; listsOk: string[]; closedKeys: string[]; groups: StagedGroup[] } | null = null;
  done: { id: string; status: string; stats: RunStats; sizes: Record<string, number> }[] = [];

  constructor(private active: ActivePosting[] = []) {}

  startRun() {
    return Promise.resolve({ id: "whole-run", startedAt: PASS_STARTED });
  }
  finishRun(id: string, status: string, _counts = {}, stats: RunStats = {}) {
    this.finished.push({ id, status, stats });
    return Promise.resolve();
  }
  activeAtsPostings() {
    return Promise.resolve(this.active);
  }
  describedKeys() {
    return Promise.resolve(new Set<string>());
  }
  knownPostings(): Promise<KnownPosting[]> {
    return Promise.resolve([]);
  }
  claimAlerts(): Promise<AlertRow[]> {
    return Promise.resolve([]);
  }
  dropPush() {
    return Promise.resolve();
  }
  upsert(records: JobRecord[]): Promise<[number, number]> {
    this.upserted.push(...roundTrip(records));
    return Promise.resolve([records.length, 0]);
  }
  markMissing(_runStarted: string, sources: string[], skip: string[]) {
    this.missing = { sources, skip };
    return Promise.resolve(0);
  }
  deactivate(keys: string[]) {
    this.deactivated.push(...keys);
    return Promise.resolve(keys.length);
  }
  expire() {
    return Promise.resolve(0);
  }
  workdayRelease() {
    return Promise.resolve();
  }
  workdayLeaseTake() {
    return Promise.resolve(false);
  }
  describedAmong() {
    return Promise.resolve(new Set<string>());
  }
  fullNext(): Promise<FullStep | null> {
    return Promise.resolve(null);
  }
  fullStage(_run: string, _status: string, stats: RunStats, listsOk: string[], closedKeys: string[], groups: StagedGroup[]) {
    this.staged = roundTrip({ stats, listsOk, closedKeys, groups });
    return Promise.resolve();
  }
  fullDone(id: string, status: string, _counts: unknown, stats: RunStats, sizes: Record<string, number>) {
    this.done.push(roundTrip({ id, status, stats, sizes }));
    return Promise.resolve();
  }
}

/** Claims as ingest_full_next does for fresh workers: queued groups in order while their costs fit, at least one. */
function claims(groups: StagedGroup[], budgetMs: number): StagedGroup[][] {
  const out: StagedGroup[][] = [];
  let i = 0;
  while (i < groups.length) {
    const take = [groups[i]];
    let used = groups[i].cost_ms;
    for (i++; i < groups.length && used + groups[i].cost_ms <= budgetMs; i++) {
      used += groups[i].cost_ms;
      take.push(groups[i]);
    }
    out.push(take);
  }
  return out;
}

const byKey = (rs: JobRecord[]) =>
  [...rs].sort((a, b) => (a.job_url_canonical < b.job_url_canonical ? -1 : a.job_url_canonical > b.job_url_canonical ? 1 : 0));

// Intent: the task's ask, "split the full pass into calls that each fit an Edge request" without changing
// what the pass writes.
Deno.test("the full pass split into steps writes the same records and closures as one whole pass", async () => {
  const { client, boards } = await fixtures();
  const config = {
    boardsYaml: boardsYaml(boards),
    seedsYaml: await Deno.readTextFile(new URL("../../../../ingest/seeds.yaml", import.meta.url)),
  };
  // A posting already stored from a board the lists don't name keeps that board in the sweep.
  const active: ActivePosting[] = [{ job_url: "https://jobs.lever.co/waabi/123", company_name: "Waabi", company_size: null }];

  const whole = new FakeFullStore(active);
  await runIngest({ client, config, store: whole, fast: false, noEnrich: true, today: TODAY });
  const wholeStats = whole.finished[0].stats;

  const split = new FakeFullStore(active);
  const lists: ListsStep = {
    step: "lists", pass: "pass-1", run_id: "lists-run", pass_started_at: PASS_STARTED, sizes: {}, links: {},
  };
  await runFullLists({ client, config, store: split, step: lists });
  const staged = split.staged!;
  const steps = claims(staged.groups, 40);
  assert(steps.length > 3, `the fixtures split into ${steps.length} steps; the test needs several`);
  for (const [i, groups] of steps.entries()) {
    const step: BoardsStep = {
      step: "boards", pass: "pass-1", run_id: `boards-run-${i}`, pass_started_at: PASS_STARTED, groups,
    };
    await runFullBoards({ client, config, store: split, step, enrichBudgetS: 0, enrichMax: 10 });
  }

  // Records: list and board records merged and collapsed exactly as in one pass.
  assert(whole.upserted.length > 50);
  assertEquals(byKey(split.upserted), byKey(whole.upserted));
  // Waabi's listed "Safety Methodologies Intern Co-op" is the board's posting: one record, from the board,
  // marked as listed.
  const waabi = split.upserted.find((r) => r.title === "Safety Methodologies Internship/Co-op 2027");
  assertEquals([waabi?.source, waabi?.list_seen], ["lever", true]);

  // Closures: the close step deactivates the lists' closed postings that no step wrote this pass.
  const written = new Set(split.upserted.map((r) => r.job_url_canonical));
  const closedBySplit = staged.closedKeys.filter((k) => !written.has(k)).concat(split.deactivated).sort();
  assert(whole.deactivated.length > 1000);
  assertEquals(closedBySplit, [...whole.deactivated].sort());

  // Missing check: the same sources may strike and the same companies are spared.
  const okSources = new Set(staged.listsOk);
  const failed = new Set<string>();
  const kept: Record<string, number> = {};
  for (const d of split.done) {
    for (const s of d.stats.ok_sources) okSources.add(s);
    for (const c of d.stats.failed_companies) failed.add(c);
    for (const [s, n] of Object.entries(d.stats.kept_by_source as Record<string, number>)) kept[s] = (kept[s] ?? 0) + n;
  }
  assertEquals([...okSources].sort(), whole.missing!.sources);
  assertEquals([...failed].sort(), whole.missing!.skip);
  assertEquals(kept, wholeStats.kept_by_source);
});

// Intent: the task's ask (each call fits an Edge request) needs a posting's records together in one
// step, and the heaviest boards first so each gets a step of its own.
Deno.test("a list posting is staged with the board its URL names, and the heaviest group comes first", () => {
  // The list posting as recorded; boards.yaml may name the company differently (its names win in mergeBoards).
  const url = "https://jobs.lever.co/bosonai/3b66f322-55eb-4c4b-9b36-028dfcdd85e9/apply";
  const listed = toRecord(rawPosting({
    source: "simplify", source_id: null, company_name: "Boson Ai", title: "MScAC Intern", job_url: url,
    locations: ["Toronto, ON, Canada"], term_hints: ["Summer 2027"],
  }), TODAY)!;
  const boson = board({ company: "Boson Artificial Intelligence", ats: "lever", slug: "bosonai" });
  const anduril = board({ company: "Anduril Industries", ats: "greenhouse", slug: "andurilindustries" });
  const cloudflare = board({ company: "Cloudflare", ats: "greenhouse", slug: "cloudflare" });
  // Board sizes (KB) as measured on 2026-12-17; Boson AI's was not measured.
  const sizes = { "greenhouse:andurilindustries": 46_193, "greenhouse:cloudflare": 9_800 };

  const groups = planGroups([boson, cloudflare, anduril], [{ record: listed, url }], sizes);

  assertEquals(groups.map((g) => g.boards.map((b) => b.slug)), [["andurilindustries"], ["cloudflare"], ["bosonai"]]);
  assertEquals(groups.map((g) => g.records.map((r) => r.company_name)), [[], [], ["Boson Ai"]]);
  // 2 ms plus 16 ms per MB, an unmeasured board as 1 MB, and 0.3 ms per list record.
  assertEquals(groups.map((g) => g.cost_ms), [Math.ceil(2 + 16 * 46_193 / 1024), Math.ceil(2 + 16 * 9_800 / 1024), 19]);
  assertEquals(groups.map((g) => g.seq), [0, 1, 2]);
});

// Intent: the task's ask (each call fits an Edge request): a first pass with no resolved short links would
// spend about 480 ms of CPU resolving them, so a lists step resolves a bounded number, and a posting over
// it is left out (not stored under its short link beside the real posting) with its company spared.
Deno.test("a lists step resolves at most its allowance of new short links and holds the rest back", async () => {
  const { client } = await fixtures();
  const config = {
    boardsYaml: "boards: []\n",
    seedsYaml: await Deno.readTextFile(new URL("../../../../ingest/seeds.yaml", import.meta.url)),
  };
  const listText = await Deno.readTextFile(new URL("lists/canadian-internship-list.md.txt", FIX));
  // Three of the list's short links were resolved by an earlier pass.
  const shortLinks = [...new Set(listText.match(/https:\/\/go\.vansh\.nyc\/\w+\?s=y/g))];
  const asked: string[] = [];
  client.resolve = (url: string) => {
    asked.push(url);
    return Promise.resolve(`https://careers.example.com/jobs/${asked.length}`);
  };
  const store = new FakeFullStore();
  const cached = Object.fromEntries(shortLinks.slice(0, 3).map((u, i) => [u, `https://careers.example.com/cached/${i}`]));
  await runFullLists({
    client, config, store, maxResolve: 5,
    step: { step: "lists", pass: "pass-1", run_id: "lists-run", pass_started_at: PASS_STARTED, sizes: {}, links: cached },
  });
  const { stats, groups } = store.staged!;

  assertEquals(asked.length, 5);
  assert(asked.every((u) => !Object.hasOwn(cached, u)), "a cached short link is not requested again");
  const records = groups.flatMap((g) => g.records);
  assertEquals(records.filter((r) => r.job_url.startsWith("https://go.vansh.nyc/")), []);
  assertEquals(records.filter((r) => r.job_url.startsWith("https://careers.example.com/jobs/")).length, 5);
  assert(stats.held_short_links > 0, "the fixture list has more short links than the step may resolve");
  assertEquals(stats.held_short_links, stats.resolved_short_links - stats.cached_short_links - 5);
  // Each spared company is one the list names beside a short link.
  assert(stats.failed_companies.length > 0);
  for (const company of stats.failed_companies) assert(listText.includes(company), company);
});

// Intent: production's first pass closed open roles from companies whose list entry sat behind a short
// link it had not resolved yet, because another list marked the same role closed and no step saw it open.
Deno.test("a lists step closes no posting of a company held back behind an unresolved short link", async () => {
  const config = {
    boardsYaml: "boards: []\n",
    seedsYaml: await Deno.readTextFile(new URL("../../../../ingest/seeds.yaml", import.meta.url)),
  };
  const stage = async (maxResolve: number) => {
    const { client } = await fixtures();
    let n = 0;
    client.resolve = (url: string) => Promise.resolve(`https://careers.example.com/jobs/${encodeURIComponent(url)}#${n++}`);
    const store = new FakeFullStore();
    await runFullLists({
      client, config, store, maxResolve,
      step: { step: "lists", pass: "pass-1", run_id: "lists-run", pass_started_at: PASS_STARTED, sizes: {}, links: {} },
    });
    return store.staged!;
  };
  const whole = await stage(Infinity);
  const bounded = await stage(5);
  const held = new Set(bounded.stats.failed_companies.map(companyKey));
  assert(held.size > 0, "the fixture lists have more short links than the step may resolve");

  // Which company each closed key belongs to, as the lists name it.
  const { client } = await fixtures();
  const listed = await collectLists(client, LISTS, {} as RunStats);
  const companyOf = new Map(
    listed.postings.filter((p) => !p.active && p.job_url).map((p) => [canonicalKey(p.job_url), companyKey(p.company_name)]),
  );

  const spared = whole.closedKeys.filter((k) => !bounded.closedKeys.includes(k));
  assert(spared.length > 0, "a held company has postings another list marks closed");
  for (const k of spared) assert(held.has(companyOf.get(k)!), `${k} was spared but its company was not held`);
  for (const k of bounded.closedKeys) assert(!held.has(companyOf.get(k)!), `${k} belongs to a held company`);
});
