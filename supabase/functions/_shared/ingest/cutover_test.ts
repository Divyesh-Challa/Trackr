import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import type { VapidKeys } from "../webpush.ts";
import { sendAlerts } from "./alerts.ts";
import { type GetOptions, type HttpClient, HttpStatusError } from "./http.ts";
import type { JobRecord } from "./models.ts";
import { dateOf } from "./pydt.ts";
import { runIngest, runWorkdayIngest, WORKDAY_LANE, WORKDAY_PAGES, workerLifeMs } from "./run.ts";
import { tierQueries, workdayBoard } from "./sources/workday.ts";
import {
  type ActivePosting, type AlertRow, type IngestStore, type KnownPosting, type PageChecked, type PageDue, type RpcClient,
  type RunStats, SupabaseStore, type WorkdayClaim, type WorkdayTenant, type WorkdayQueue,
} from "./store.ts";

// deno-lint-ignore no-explicit-any
type Json = any;

const TODAY = dateOf(2026, 12, 14);
const BOARDS = `boards:\n- company: Acme\n  ats: greenhouse\n  slug: acme\n`;
const VAPID: VapidKeys = { publicKey: "pub", privateKey: "priv", subject: "https://trackr.test" };

const gh = (id: number, title: string, city = "Toronto, ON") => ({
  id, title, absolute_url: `https://boards.greenhouse.io/acme/jobs/${id}`, location: { name: city },
  content: "<p>Summer 2027 internship.</p>", first_published: "2026-12-13T12:00:00Z",
});

const stored = (key: string, title: string, active = true): KnownPosting => ({
  key, job_url: `https://boards.greenhouse.io/acme/jobs/${key.split(":").pop()}`, company_name: "Acme", title,
  city: "Toronto", province: "ON", is_active: active,
});

class FakeLiveStore implements IngestStore, WorkdayQueue {
  startedStats: RunStats | undefined;
  finished: { id: string; status: string; counts: Record<string, number | undefined>; stats: RunStats } | null = null;
  upserted: JobRecord[] = [];
  deactivatedKeys: string[] = [];
  markMissingArgs: { runStarted: string; sources: string[]; skipCompanies: string[] } | null = null;
  expiredCalled = 0;
  alertsClaimed = 0;
  droppedEndpoints: string[] = [];
  workdayAsked: { tenants: WorkdayTenant[]; budget: number; leaseS: number } | null = null;
  workdayReleased = 0;
  pagesAsked: { max: number; periodMin: number } | null = null;
  pagesChecked: { results: PageChecked[]; retryMin: number } | null = null;

  constructor(
    private opts: {
      known?: KnownPosting[] | Error;
      active?: ActivePosting[];
      described?: Set<string>;
      alerts?: AlertRow[];
      claims?: WorkdayClaim[];
      pagesDue?: PageDue[];
      pagesClosed?: number;
    } = {},
  ) {}

  startRun(stats?: RunStats) {
    this.startedStats = stats;
    return Promise.resolve({ id: "live-run-1", startedAt: "2026-12-14T15:00:00Z" });
  }
  finishRun(
    runId: string,
    status: string,
    counts: { inserted?: number; updated?: number; deactivated?: number } = {},
    stats: RunStats = {},
  ) {
    this.finished = { id: runId, status, counts, stats };
    return Promise.resolve();
  }
  activeAtsPostings() {
    return Promise.resolve(this.opts.active ?? []);
  }
  describedKeys() {
    return Promise.resolve(this.opts.described ?? new Set<string>());
  }
  knownPostings() {
    if (this.opts.known instanceof Error) return Promise.reject(this.opts.known);
    return Promise.resolve(this.opts.known ?? []);
  }
  claimAlerts() {
    this.alertsClaimed += 1;
    return Promise.resolve(this.opts.alerts ?? []);
  }
  dropPush(endpoint: string) {
    this.droppedEndpoints.push(endpoint);
    return Promise.resolve();
  }
  upsert(records: JobRecord[]): Promise<[number, number]> {
    this.upserted.push(...records);
    return Promise.resolve([records.length, 0]);
  }
  markMissing(runStarted: string, sources: string[], skipCompanies: string[]) {
    this.markMissingArgs = { runStarted, sources, skipCompanies };
    return Promise.resolve(2);
  }
  deactivate(keys: string[]) {
    this.deactivatedKeys.push(...keys);
    return Promise.resolve(keys.length);
  }
  expire() {
    this.expiredCalled += 1;
    return Promise.resolve(1);
  }
  workdayClaim(tenants: WorkdayTenant[], budget: number, leaseS: number) {
    this.workdayAsked = { tenants, budget, leaseS };
    return Promise.resolve(this.opts.claims ?? []);
  }
  workdayRelease() {
    this.workdayReleased += 1;
    return Promise.resolve();
  }
  workdayPagesDue(max: number, periodMin: number) {
    this.pagesAsked = { max, periodMin };
    return Promise.resolve((this.opts.pagesDue ?? []).slice(0, max));
  }
  workdayPagesChecked(results: PageChecked[], retryMin: number) {
    this.pagesChecked = { results, retryMin };
    return Promise.resolve(this.opts.pagesClosed ?? 0);
  }
}

class LiveHttpClient implements HttpClient {
  gets: string[] = [];
  posts: { url: string; body: Json }[] = [];
  constructor(
    private handlers: {
      json?: (url: string) => Json;
      text?: (url: string) => string;
      post?: (url: string, body: Json) => Json;
    },
  ) {}
  getJson(url: string, _opts?: GetOptions) {
    this.gets.push(url);
    return this.handlers.json ? Promise.resolve(this.handlers.json(url)) : Promise.reject(new Error(`unexpected getJson ${url}`));
  }
  getText(url: string) {
    this.gets.push(url);
    return this.handlers.text ? Promise.resolve(this.handlers.text(url)) : Promise.resolve("");
  }
  postJson(url: string, body: Json) {
    this.posts.push({ url, body });
    return this.handlers.post ? Promise.resolve(this.handlers.post(url, body)) : Promise.reject(new Error(`unexpected postJson ${url}`));
  }
  resolve(url: string) {
    return Promise.resolve(url);
  }
}

Deno.test("workerLifeMs defaults to 150 s Free and accepts Pro overrides", () => {
  assertEquals(workerLifeMs(undefined), 150_000);
  assertEquals(workerLifeMs(""), 150_000);
  assertEquals(workerLifeMs("not-a-number"), 150_000);
  assertEquals(workerLifeMs("10000"), 150_000);
  assertEquals(workerLifeMs("400000"), 400_000);
  assertEquals(workerLifeMs("150000"), 150_000);
});

Deno.test("sendAlerts skips claiming when VAPID keys are absent", async () => {
  const store = new FakeLiveStore({
    alerts: [{
      endpoint: "https://push.test/1", p256dh: "k", auth: "a",
      job_id: "j1", title: "SWE Intern", company_name: "Acme", place: "Toronto",
    }],
  });
  const res = await sendAlerts(store, { keys: null });
  assertEquals(res, { skipped: "no VAPID keys" });
  assertEquals(store.alertsClaimed, 0);
});

Deno.test("sendAlerts delivers pushes, drops expired subscriptions once, and counts failures", async () => {
  const store = new FakeLiveStore({
    alerts: [
      { endpoint: "https://push.test/ok", p256dh: "k1", auth: "a1", job_id: "j1", title: "SWE Intern", company_name: "Acme", place: "Toronto" },
      { endpoint: "https://push.test/gone", p256dh: "k2", auth: "a2", job_id: "j1", title: "SWE Intern", company_name: "Acme", place: "Toronto" },
      { endpoint: "https://push.test/gone", p256dh: "k2", auth: "a2", job_id: "j2", title: "Data Intern", company_name: "Beta", place: "Montreal" },
      { endpoint: "https://push.test/err", p256dh: "k3", auth: "a3", job_id: "j1", title: "SWE Intern", company_name: "Acme", place: "Toronto" },
    ],
  });
  const pushed: { endpoint: string; payload: unknown }[] = [];
  const res = await sendAlerts(store, {
    keys: VAPID,
    log: () => {},
    push: (sub, payload) => {
      pushed.push({ endpoint: sub.endpoint, payload });
      if (sub.endpoint.endsWith("/ok")) return Promise.resolve(201);
      if (sub.endpoint.endsWith("/gone")) return Promise.resolve(410);
      return Promise.resolve(502);
    },
  });
  assertEquals(res, { sent: 1, dropped: 1, failed: 1 });
  assertEquals(store.droppedEndpoints, ["https://push.test/gone"]);
  assertEquals(pushed.filter((p) => p.endpoint.endsWith("/gone")).length, 1, "expired device is not pushed a second time");
});

Deno.test("live fast lane writes new postings via store, records lane metadata, sends alerts, and skips closures", async () => {
  const client = new LiveHttpClient({
    json: (url) => url.includes("/boards/acme/") ? { jobs: [gh(1, "SWE Intern"), gh(2, "ML Intern")] } : { jobs: [] },
  });
  const store = new FakeLiveStore({
    known: [stored("greenhouse:acme:1", "SWE Intern")],
    alerts: [{ endpoint: "https://push.test/u1", p256dh: "k", auth: "a", job_id: "j2", title: "ML Intern", company_name: "Acme", place: "Toronto" }],
  });
  const res = await runIngest({
    client,
    config: { boardsYaml: BOARDS },
    store,
    fast: true,
    lane: "boards",
    shard: { index: 0, count: 1 },
    today: TODAY,
    alerts: (s) => sendAlerts(s, { keys: VAPID, push: () => Promise.resolve(201) }),
  });
  assertEquals(res.runId, "live-run-1");
  assertEquals(res.status, "succeeded");
  assertEquals(res.inserted, 1);
  assertEquals(store.upserted.map((r) => r.title), ["ML Intern"]);
  assertEquals(store.startedStats, { mode: "fast", lane: "boards", shard: "0/1" });
  assertEquals(store.finished?.stats.mode, "fast");
  assertEquals(store.finished?.stats.lane, "boards");
  assertEquals(store.finished?.stats.alerts, { sent: 1, dropped: 0, failed: 0 });
  assertEquals(store.deactivatedKeys, []);
  assertEquals(store.markMissingArgs, null);
  assertEquals(store.expiredCalled, 0);
});

Deno.test("live fast lane fatal error preserves lane and mode on failed ingest_runs row", async () => {
  const store = new FakeLiveStore({ known: new Error("db timeout") });
  await assertRejects(() =>
    runIngest({ client: new LiveHttpClient({}), config: { boardsYaml: BOARDS }, store, fast: true, lane: "boards" })
  );
  assertEquals(store.finished?.status, "failed");
  assertEquals(store.finished?.stats.lane, "boards");
  assertEquals(store.finished?.stats.mode, "fast");
  assert(String(store.finished?.stats.fatal).includes("db timeout"));
});

const ACME_WD = workdayBoard({ name: "Acme Bank", host: "acme.wd3.myworkdayjobs.com", tenant: "acme", site: "Campus", tier: "hot" });
const BETA_WD = workdayBoard({ name: "Beta Co", host: "beta.wd5.myworkdayjobs.com", tenant: "beta", site: "Jobs", tier: "cold" });
const wdJob = (req: string, title: string, where: string) => ({
  title, externalPath: `/job/Toronto/${title.replace(/\W+/g, "-")}_${req}`, locationsText: where, postedOn: "Posted Today",
  bulletFields: [req],
});

Deno.test("live Workday queue claims within budget, writes new postings live, sends alerts, and releases lease", async () => {
  const client = new LiveHttpClient({
    post: () => ({ jobPostings: [wdJob("R1", "Software Developer Intern", "Toronto, Ontario, Canada")] }),
  });
  const store = new FakeLiveStore({
    claims: [{ slug: "beta/Jobs", sweeps: 2 }],
    alerts: [{ endpoint: "https://push.test/wd", p256dh: "k", auth: "a", job_id: "jwd", title: "Software Developer Intern", company_name: "Beta Co", place: "Toronto" }],
  });
  const res = await runWorkdayIngest({
    client,
    config: {},
    store,
    tenants: [ACME_WD, BETA_WD],
    budgetMs: 385_000, // Pro 400 s minus 15 s margin
    today: TODAY,
    alerts: (s) => sendAlerts(s, { keys: VAPID, push: () => Promise.resolve(201) }),
  });
  assert(res !== null);
  assertEquals(store.workdayAsked, {
    tenants: [
      { slug: "acme/Campus", tier: "hot", period_min: 5, cost: 1 },
      { slug: "beta/Jobs", tier: "cold", period_min: 60, cost: 2 },
    ],
    budget: Math.floor(385_000 / WORKDAY_LANE.requestMs) - WORKDAY_LANE.places,
    leaseS: 385,
  });
  assertEquals(client.posts.map((p) => p.body.searchText), tierQueries("cold", 2));
  assertEquals(res.inserted, 1);
  assertEquals(store.startedStats, { mode: "workday", lane: "workday" });
  assertEquals(store.finished?.stats.mode, "workday");
  assertEquals(store.finished?.stats.lane, "workday");
  assertEquals(store.finished?.stats.alerts, { sent: 1, dropped: 0, failed: 0 });
  assertEquals(store.workdayReleased, 1);
  assertEquals(store.markMissingArgs, null);
});

Deno.test("live Workday queue returns null when idle or budget is too small and releases lease on error", async () => {
  const idleStore = new FakeLiveStore({ claims: [] });
  assertEquals(
    await runWorkdayIngest({ client: new LiveHttpClient({}), config: {}, store: idleStore, tenants: [ACME_WD], budgetMs: 100_000 }),
    null,
  );
  assertEquals(idleStore.startedStats, undefined);
  assertEquals(idleStore.pagesAsked, null, "without the lease no page is checked");

  const lowBudgetStore = new FakeLiveStore({ claims: [{ slug: "acme/Campus", sweeps: 0 }] });
  assertEquals(
    await runWorkdayIngest({ client: new LiveHttpClient({}), config: {}, store: lowBudgetStore, tenants: [ACME_WD], budgetMs: 8_000 }),
    null,
  );
  assertEquals(lowBudgetStore.workdayAsked, null);

  const failStore = new FakeLiveStore({ claims: [{ slug: "acme/Campus", sweeps: 0 }], known: new Error("boom") });
  await assertRejects(() =>
    runWorkdayIngest({ client: new LiveHttpClient({}), config: {}, store: failStore, tenants: [ACME_WD], budgetMs: 100_000 })
  );
  assertEquals(failStore.workdayReleased, 1);
  assertEquals(failStore.finished?.status, "failed");
  assertEquals(failStore.finished?.stats.lane, "workday");
});

Deno.test("live full pass fetches lists and boards, enriches within budget, sends alerts, and runs closures", async () => {
  const client = new LiveHttpClient({
    json: (url) => {
      if (url.includes("listings.json")) {
        return [
          {
            id: "s1", company_name: "ShopCo", title: "Software Engineering Intern",
            url: "https://shopco.wd3.myworkdayjobs.com/Campus/job/Toronto/SWE-Intern_R99",
            locations: ["Toronto, ON"], date_posted: 1797206400, terms: ["Summer 2027"], active: true, is_visible: true,
          },
          {
            id: "s2", company_name: "OldCo", title: "Data Intern",
            url: "https://boards.greenhouse.io/oldco/jobs/42",
            locations: ["Waterloo, ON"], date_posted: 1797120000, terms: ["Summer 2027"], active: false, is_visible: true,
          },
        ];
      }
      if (url.includes("/wday/cxs/shopco/Campus/job/Toronto/SWE-Intern_R99")) {
        return { jobPostingInfo: { jobDescription: "<p>Build distributed systems in Summer 2027.</p>" } };
      }
      if (url.includes("/boards/acme/")) return { jobs: [gh(10, "Backend Intern")] };
      return { jobs: [] };
    },
    text: () => "",
  });
  const store = new FakeLiveStore({
    alerts: [{ endpoint: "https://push.test/full", p256dh: "k", auth: "a", job_id: "j10", title: "Backend Intern", company_name: "Acme", place: "Toronto" }],
  });
  const res = await runIngest({
    client,
    config: { boardsYaml: BOARDS },
    store,
    fast: false,
    lane: "full",
    today: TODAY,
    enrichBudgetS: () => 30,
    alerts: (s) => sendAlerts(s, { keys: VAPID, push: () => Promise.resolve(201) }),
  });
  assertEquals(res.status, "succeeded");
  assertEquals(store.startedStats, { mode: "full", lane: "full" });
  assertEquals(store.finished?.stats.mode, "full");
  assertEquals(store.finished?.stats.lane, "full");
  assertEquals(store.finished?.stats.enriched?.filled, 1);
  assert(store.upserted.some((r) => r.company_name === "ShopCo" && r.description_md?.includes("distributed systems")));
  assertEquals(store.deactivatedKeys, ["greenhouse:42"]);
  assertEquals(store.markMissingArgs?.runStarted, "2026-12-14T15:00:00Z");
  assert(store.markMissingArgs?.sources.includes("simplify"));
  assert(store.markMissingArgs?.sources.includes("greenhouse"));
  assertEquals(store.expiredCalled, 1);
  assertEquals(res.deactivated, 4); // 1 closed + 2 markMissing + 1 expire
  assertEquals(store.finished?.stats.alerts, { sent: 1, dropped: 0, failed: 0 });
});

Deno.test("SupabaseStore.startRun forwards initial lane stats to ingest_start_run", async () => {
  // deno-lint-ignore no-explicit-any
  const calls: any[] = [];
  const db: RpcClient = {
    rpc(fn, args) {
      calls.push({ fn, args });
      return Promise.resolve({ data: [{ id: "u1", started_at: "2026-12-14T15:00:00Z" }], error: null });
    },
  };
  const store = new SupabaseStore(db);
  await store.startRun({ mode: "fast", lane: "boards", shard: "1/4" });
  await store.startRun();
  assertEquals(calls, [
    { fn: "ingest_start_run", args: { p_stats: { mode: "fast", lane: "boards", shard: "1/4" } } },
    { fn: "ingest_start_run", args: undefined },
  ]);
});

Deno.test("live fast lane: a role shown under another requisition is not new", async () => {
  const client = new LiveHttpClient({ json: (url) => url.includes("/boards/acme/") ? { jobs: [gh(7, "SWE Intern")] } : { jobs: [] } });
  const store = new FakeLiveStore({ known: [stored("greenhouse:acme:1", "SWE Intern")] });
  const res = await runIngest({ client, config: { boardsYaml: BOARDS }, store, fast: true, lane: "boards", today: TODAY });
  assertEquals(res.inserted, 0);
  assertEquals(store.upserted, []);
});

Deno.test("live fast lane: a board error makes the run partial, not failed", async () => {
  const client = new LiveHttpClient({ json: () => {
    throw new Error("boom");
  } });
  const store = new FakeLiveStore();
  const res = await runIngest({ client, config: { boardsYaml: BOARDS }, store, fast: true, lane: "boards", today: TODAY });
  assertEquals(res.status, "partial");
  assertEquals(store.finished?.status, "partial");
  assertEquals(store.upserted, []);
});

Deno.test("live Workday queue: untiered tenants are never offered to the claim", async () => {
  const untiered = workdayBoard({ name: "Gamma", host: "gamma.wd1.myworkdayjobs.com", tenant: "gamma", site: "Ext" });
  const store = new FakeLiveStore({ claims: [] });
  await runWorkdayIngest({ client: new LiveHttpClient({}), config: {}, store, tenants: [ACME_WD, untiered], budgetMs: 100_000 });
  assertEquals(store.workdayAsked?.tenants.map((t) => t.slug), ["acme/Campus"]);
});

Deno.test("live Workday queue: detail fetches per call are capped at WORKDAY_LANE.places", async () => {
  const jobs = Array.from({ length: 5 }, (_, i) => wdJob(`R${i}`, `Data Analyst Co-op ${i}`, "2 Locations"));
  const client = new LiveHttpClient({ post: () => ({ jobPostings: jobs }) });
  const store = new FakeLiveStore({ claims: [{ slug: "acme/Campus", sweeps: 0 }] });
  const res = await runWorkdayIngest({ client, config: {}, store, tenants: [ACME_WD], budgetMs: 100_000, today: TODAY });
  assert(res !== null);
  assertEquals(store.finished?.stats.workday_places.asked, WORKDAY_LANE.places);
});

// Closing Workday roles whose page is gone: the lane checks due postings' pages with what its searches leave.
const WD_OPEN = "https://acme.wd3.myworkdayjobs.com/Campus/job/Toronto/Data-Analyst-Co-op_R10";
const WD_GONE = "https://acme.wd3.myworkdayjobs.com/Campus/job/Toronto/Software-Developer-Intern_R11";
const WD_LIMITED = "https://acme.wd3.myworkdayjobs.com/Campus/job/Toronto/QA-Intern_R12";
// Workday's answer for a posting it took down, as recorded in sources/workday_test.ts.
const TAKEN_DOWN = '{"errorCode":"S22","errorCaseId":"0AD8F1MXS7KPHJ","httpStatus":403,"message":"permission denied","messageParams":{}}';
const pageClient = () =>
  new LiveHttpClient({
    post: () => ({ jobPostings: [] }),
    json: (url) => {
      if (url.endsWith("_R10")) return { jobPostingInfo: { title: "Data Analyst Co-op" } };
      if (url.endsWith("_R11")) throw new HttpStatusError(403, url, TAKEN_DOWN);
      throw new HttpStatusError(429, url);
    },
  });

Deno.test("live Workday queue checks due pages and closes those gone, on the run's counts", async () => {
  const client = pageClient();
  const store = new FakeLiveStore({
    claims: [{ slug: "beta/Jobs", sweeps: 0 }],
    pagesDue: [{ job_id: "j-open", job_url: WD_OPEN }, { job_id: "j-gone", job_url: WD_GONE }],
    pagesClosed: 1,
  });
  const res = await runWorkdayIngest({ client, config: {}, store, tenants: [ACME_WD, BETA_WD], budgetMs: 100_000, today: TODAY });
  assert(res !== null);
  assertEquals(store.pagesAsked, { max: WORKDAY_LANE.pages, periodMin: WORKDAY_PAGES.periodMin });
  assertEquals(client.gets, [
    "https://acme.wd3.myworkdayjobs.com/wday/cxs/acme/Campus/job/Toronto/Data-Analyst-Co-op_R10",
    "https://acme.wd3.myworkdayjobs.com/wday/cxs/acme/Campus/job/Toronto/Software-Developer-Intern_R11",
  ]);
  assertEquals(store.pagesChecked, {
    results: [{ job_id: "j-open", found: true }, { job_id: "j-gone", found: false }],
    retryMin: WORKDAY_PAGES.retryMin,
  });
  assertEquals(store.finished?.stats.page_checks, { asked: 2, open: 1, gone: 1, no_answer: 0, closed: 1 });
  assertEquals(res.deactivated, 1);
  assertEquals(store.finished?.counts.deactivated, 1);
  assertEquals(store.workdayReleased, 1);
});

Deno.test("live Workday queue: a check with no answer is retried, and a page with no detail is skipped", async () => {
  const store = new FakeLiveStore({
    claims: [{ slug: "beta/Jobs", sweeps: 0 }],
    pagesDue: [{ job_id: "j-limited", job_url: WD_LIMITED }, { job_id: "j-list", job_url: "https://boards.greenhouse.io/acme/jobs/9" }],
  });
  await runWorkdayIngest({ client: pageClient(), config: {}, store, tenants: [BETA_WD], budgetMs: 100_000, today: TODAY });
  assertEquals(store.pagesChecked?.results, [{ job_id: "j-limited", found: null }]);
  assertEquals(store.finished?.stats.page_checks, { asked: 2, open: 0, gone: 0, no_answer: 1, closed: 0 });
});

Deno.test("live Workday queue: page checks use only the requests the searches leave", async () => {
  // 20 s: 5 requests, 2 kept for detail fetches, 2 for the cold tenant's searches, so 1 page check.
  const one = new FakeLiveStore({ claims: [{ slug: "beta/Jobs", sweeps: 0 }] });
  await runWorkdayIngest({ client: pageClient(), config: {}, store: one, tenants: [BETA_WD], budgetMs: 20_000, today: TODAY });
  assertEquals(one.pagesAsked?.max, 1);

  // 16 s: 4 requests, 2 for details and 2 for the searches, so none left.
  const none = new FakeLiveStore({ claims: [{ slug: "beta/Jobs", sweeps: 0 }] });
  await runWorkdayIngest({ client: pageClient(), config: {}, store: none, tenants: [BETA_WD], budgetMs: 16_000, today: TODAY });
  assertEquals(none.pagesAsked, null);
  assertEquals(none.finished?.stats.page_checks, undefined);
});

Deno.test("SupabaseStore page checks call ingest_workday_pages_due and ingest_workday_pages_checked", async () => {
  // deno-lint-ignore no-explicit-any
  const calls: any[] = [];
  const db: RpcClient = {
    rpc(fn, args) {
      calls.push({ fn, args });
      if (fn === "ingest_workday_pages_due") return Promise.resolve({ data: [{ job_id: "u1", job_url: WD_OPEN }], error: null });
      return Promise.resolve({ data: 1, error: null });
    },
  };
  const store = new SupabaseStore(db);
  assertEquals(await store.workdayPagesDue(2, 1440), [{ job_id: "u1", job_url: WD_OPEN }]);
  assertEquals(await store.workdayPagesChecked([{ job_id: "u1", found: false }], 60), 1);
  assertEquals(await store.workdayPagesChecked([], 60), 0);
  assertEquals(calls, [
    { fn: "ingest_workday_pages_due", args: { p_max: 2, p_period_min: 1440 } },
    { fn: "ingest_workday_pages_checked", args: { p_results: [{ job_id: "u1", found: false }], p_retry_min: 60 } },
  ]);
});
