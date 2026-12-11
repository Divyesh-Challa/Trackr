import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import type { GetOptions, HttpClient } from "./http.ts";
import { dateOf } from "./pydt.ts";
import { collect, shardOf } from "./run.ts";
import { sweepQueries, tierQueries, WORKDAY_QUERIES, workdayBoard } from "./sources/workday.ts";
import { recordHash, runShadow, runWorkdayLane, WORKDAY_LANE } from "./shadow.ts";
import {
  type KnownPosting, type RpcClient, type RunStats, type ShadowKey, type ShadowStore, SupabaseStore, type WorkdayClaim,
  type WorkdayTenant,
} from "./store.ts";

const TODAY = dateOf(2026, 12, 10);
const BOARDS = `boards:\n- company: Acme\n  ats: greenhouse\n  slug: acme\n`;

const gh = (id: number, title: string, city = "Toronto, ON") => ({
  id, title, absolute_url: `https://boards.greenhouse.io/acme/jobs/${id}`, location: { name: city },
  content: "<p>Summer 2027 internship.</p>", first_published: "2026-12-09T12:00:00Z",
});

class FakeClient implements HttpClient {
  constructor(private jobs: unknown[] | Error) {}
  getJson(url: string, _opts?: GetOptions) {
    if (this.jobs instanceof Error) return Promise.reject(this.jobs);
    if (!url.includes("/boards/acme/")) return Promise.resolve({ jobs: [] });
    return Promise.resolve({ jobs: this.jobs });
  }
  getText() {
    return Promise.reject(new Error("unused"));
  }
  postJson() {
    return Promise.reject(new Error("unused"));
  }
  resolve(url: string) {
    return Promise.resolve(url);
  }
}

class FakeStore implements ShadowStore {
  finished: { status: string; stats: RunStats; keys: ShadowKey[] } | null = null;
  constructor(private known: KnownPosting[] | Error = []) {}
  knownPostings() {
    return this.known instanceof Error ? Promise.reject(this.known) : Promise.resolve(this.known);
  }
  started: [number, number] | null = null;
  lane: string | null = null;
  shadow = new Set<string>();
  shadowStart(run: { lane: string; shard: number; shards: number }) {
    this.started = [run.shard, run.shards];
    this.lane = run.lane;
    return Promise.resolve("run-1");
  }
  shadowKeys() {
    return Promise.resolve(this.shadow);
  }
  shadowFinish(_id: string, status: string, stats: RunStats, keys: ShadowKey[]) {
    this.finished = { status, stats, keys };
    return Promise.resolve();
  }
}

const stored = (key: string, title: string, active = true): KnownPosting => ({
  key, job_url: `https://boards.greenhouse.io/acme/jobs/${key.split(":").pop()}`, company_name: "Acme", title,
  city: "Toronto", province: "ON", is_active: active,
});

Deno.test("shadow run records every kept posting and marks the ones the fast lane would insert", async () => {
  const client = new FakeClient([
    gh(1, "Software Engineer Intern"), // already stored
    gh(2, "Data Science Intern"), // new
    gh(3, "Software Engineer Intern - Backend"), // new
    gh(4, "Senior Software Engineer"), // not a student role
    gh(5, "Data Science Intern"), // repost of #2's role under another requisition: collapses in normalize
  ]);
  const store = new FakeStore([stored("greenhouse:acme:1", "Software Engineer Intern")]);
  const res = await runShadow({ client, config: { boardsYaml: BOARDS }, store, today: TODAY });

  assertEquals(res.status, "succeeded");
  const byKey = Object.fromEntries(res.keys.map((k) => [k.key, k.is_new]));
  assertEquals(Object.keys(byKey).length, 3);
  assertEquals(Object.values(byKey).filter((v) => v).length, 2, "two new postings");
  assert(res.keys.some((k) => !k.is_new && k.title === "Software Engineer Intern"), "the stored one is not new");
  assertEquals(store.finished?.stats.new, 2);
  assertEquals(store.finished?.stats.kept, 3);
  assertEquals(store.finished?.stats.mode, "shadow-fast");
  assert(res.keys.every((k) => /^[0-9a-f]{64}$/.test(k.hash)));
});

Deno.test("a role shown under another requisition is not new", async () => {
  const client = new FakeClient([gh(7, "Software Engineer Intern")]);
  const store = new FakeStore([stored("greenhouse:acme:1", "Software Engineer Intern")]);
  const res = await runShadow({ client, config: { boardsYaml: BOARDS }, store, today: TODAY });
  assertEquals(res.keys.map((k) => k.is_new), [false]);
});

Deno.test("a board error makes the run partial, not failed", async () => {
  const store = new FakeStore();
  const res = await runShadow({ client: new FakeClient(new Error("boom")), config: { boardsYaml: BOARDS }, store });
  assertEquals(res.status, "partial");
  assertEquals(store.finished?.keys, []);
});

Deno.test("a fatal error still finishes the run as failed", async () => {
  const store = new FakeStore(new Error("db down"));
  await assertRejects(() => runShadow({ client: new FakeClient([]), config: { boardsYaml: BOARDS }, store }));
  assertEquals(store.finished?.status, "failed");
  assert(String(store.finished?.stats.fatal).includes("db down"));
});

Deno.test("shards split the boards by company and cover each exactly once", async () => {
  const names = Array.from({ length: 40 }, (_, i) => `Company ${i}`);
  const counts = [0, 0, 0, 0];
  for (const n of names) counts[shardOf(n, 4)] += 1;
  assertEquals(counts.reduce((a, b) => a + b), 40);
  assert(counts.every((c) => c > 0), "every shard gets some companies");
  assertEquals(shardOf("Acme Inc.", 4), shardOf("acme", 4), "one company's boards share a shard");

  const seen: number[] = [];
  for (let index = 0; index < 4; index++) {
    const store = new FakeStore();
    const res = await runShadow({
      client: new FakeClient([gh(2, "Data Science Intern")]), config: { boardsYaml: BOARDS }, store, today: TODAY,
      shard: { index, count: 4 },
    });
    assertEquals(store.started, [index, 4]);
    seen.push(res.keys.length);
  }
  assertEquals(seen.filter((n) => n === 1).length, 1, "Acme's board is scanned by exactly one shard");
});

Deno.test("record hash ignores key order", async () => {
  // deno-lint-ignore no-explicit-any
  const a: any = { title: "x", source: "lever", terms: ["S27"] };
  // deno-lint-ignore no-explicit-any
  const b: any = { terms: ["S27"], source: "lever", title: "x" };
  assertEquals(await recordHash(a), await recordHash(b));
  assert((await recordHash(a)) !== (await recordHash({ ...a, title: "y" })));
});

Deno.test("store pages by key cursor until a short page", async () => {
  const keys = Array.from({ length: 2500 }, (_, i) => `k${String(i).padStart(5, "0")}`);
  // deno-lint-ignore no-explicit-any
  const calls: any[] = [];
  const db: RpcClient = {
    rpc(fn, args) {
      calls.push({ fn, ...args });
      const after = args?.p_after ?? "";
      const page = keys.filter((k) => k > after).slice(0, args?.p_limit).map((key) => ({ key }));
      return Promise.resolve({ data: page, error: null });
    },
  };
  const got = await new SupabaseStore(db).describedKeys();
  assertEquals(got.size, 2500);
  assertEquals(calls.map((c) => c.p_after), [null, "k00999", "k01999"]);
  assert(calls.every((c) => c.fn === "ingest_described_keys" && c.p_limit === 1000));
});

Deno.test("alert claims are one bounded call", async () => {
  // deno-lint-ignore no-explicit-any
  const calls: any[] = [];
  const db: RpcClient = {
    rpc(fn, args) {
      calls.push({ fn, ...args });
      return Promise.resolve({ data: [], error: null });
    },
  };
  await new SupabaseStore(db).claimAlerts();
  assertEquals(calls, [{ fn: "ingest_claim_alerts", p_max_jobs: 50 }]);
});

Deno.test("non-student postings are dropped per board, after the board's size and count are read", async () => {
  const jobs = [gh(1, "Software Engineer Intern"), ...Array.from({ length: 30 }, (_, i) => gh(100 + i, `Senior Engineer ${i}`))];
  const { postings, stats } = await collect({
    client: new FakeClient(jobs), config: { boardsYaml: BOARDS }, known: [], fast: true, today: TODAY,
  });
  assertEquals(postings.length, 1, "only the student posting is held");
  assertEquals(stats.boards.postings_by_ats, { greenhouse: 31 }, "the board's full count is still reported");
  assertEquals(postings[0].company_size, "mid", "size comes from all 31 openings");
});

// A Workday tenant: search results by POST, posting details by GET.
class WorkdayClient implements HttpClient {
  posts: { url: string; body: Json }[] = [];
  gets: string[] = [];
  constructor(private results: Json[], private details: Record<string, Json>) {}
  getJson(url: string) {
    this.gets.push(url);
    const d = Object.entries(this.details).find(([k]) => url.endsWith(k));
    return d ? Promise.resolve(d[1]) : Promise.reject(new Error(`no detail for ${url}`));
  }
  getText() {
    return Promise.reject(new Error("unused"));
  }
  postJson(url: string, body: Json) {
    this.posts.push({ url, body });
    return Promise.resolve({ jobPostings: this.results });
  }
  resolve(url: string) {
    return Promise.resolve(url);
  }
}
// deno-lint-ignore no-explicit-any
type Json = any;

const ACME_WD = workdayBoard({ name: "Acme Bank", host: "acme.wd3.myworkdayjobs.com", tenant: "acme", site: "Campus", tier: "hot" });
const wdJob = (req: string, title: string, where: string) => ({
  title, externalPath: `/job/Toronto/${title.replace(/\W+/g, "-")}_${req}`, locationsText: where, postedOn: "Posted Today",
  bulletFields: [req],
});

Deno.test("a Workday lane places multi-site postings from their detail, once", async () => {
  const client = new WorkdayClient(
    [wdJob("R1", "Software Developer Intern", "Toronto, Ontario, Canada"), wdJob("R2", "Data Analyst Co-op", "3 Locations"),
      wdJob("R3", "Senior Manager", "2 Locations")],
    { "_R2": { jobPostingInfo: { location: "Toronto, Ontario, Canada", additionalLocations: ["Montreal, Quebec, Canada", "Austin, Texas, United States of America"], jobDescription: "<p>Summer 2027 co-op.</p>" } } },
  );
  const store = new FakeStore();
  const res = await runShadow({ client, config: {}, store, today: TODAY, lane: "workday-hot", boards: [ACME_WD] });
  assertEquals(store.lane, "workday-hot");
  assertEquals(res.keys.length, 2, "the placed co-op is kept beside the single-site intern role");
  assertEquals(client.gets.length, 1, "only the student posting without places got a detail fetch");
  assertEquals(res.stats.workday_places, { asked: 1, failed: 0 });

  // Next sweep: the shadow already kept it, so no second detail fetch.
  const again = new WorkdayClient(client["results"], client["details"]);
  const store2 = new FakeStore();
  store2.shadow = new Set(res.keys.map((k) => k.key));
  await runShadow({ client: again, config: {}, store: store2, today: TODAY, lane: "workday-hot", boards: [ACME_WD] });
  assertEquals(again.gets.length, 0);
});

Deno.test("a failed detail fetch records why", async () => {
  const client = new WorkdayClient([wdJob("R2", "Data Analyst Co-op", "3 Locations")], {});
  const res = await runShadow({ client, config: {}, store: new FakeStore(), today: TODAY, lane: "workday-hot", boards: [ACME_WD] });
  assertEquals(res.stats.workday_places.failed, 1);
  assert(String(res.stats.workday_places.error).includes("no detail for"));
});

Deno.test("the lane's period sets the Workday keyword rotation", async () => {
  const terms = async (periodMin: number) => {
    const client = new WorkdayClient([], {});
    await runShadow({ client, config: {}, store: new FakeStore(), lane: "workday-cold", periodMin, boards: [ACME_WD] });
    return client.posts.map((p) => p.body.searchText);
  };
  const sweep = Math.floor(Date.now() / 3_600_000);
  assertEquals(await terms(60), tierQueries("hot", sweep));
});

class QueueStore extends FakeStore {
  asked: { tenants: WorkdayTenant[]; budget: number; leaseS: number } | null = null;
  released = 0;
  constructor(private claims: WorkdayClaim[], known: KnownPosting[] | Error = []) {
    super(known);
  }
  workdayClaim(tenants: WorkdayTenant[], budget: number, leaseS: number) {
    this.asked = { tenants, budget, leaseS };
    return Promise.resolve(this.claims);
  }
  workdayRelease() {
    this.released += 1;
    return Promise.resolve();
  }
}

const BETA_WD = workdayBoard({ name: "Beta Co", host: "beta.wd5.myworkdayjobs.com", tenant: "beta", site: "Jobs", tier: "cold" });
const UNTIERED = workdayBoard({ name: "Gamma", host: "gamma.wd1.myworkdayjobs.com", tenant: "gamma", site: "Ext" });

Deno.test("the Workday queue sweeps only the claimed tenants, each on its own keyword rotation", async () => {
  const client = new WorkdayClient([], {});
  const store = new QueueStore([{ slug: "beta/Jobs", sweeps: 1 }]);
  const res = await runWorkdayLane({ client, config: {}, store, today: TODAY, tenants: [ACME_WD, BETA_WD, UNTIERED], budgetMs: 100_000 });
  assertEquals(store.asked, {
    tenants: [{ slug: "acme/Campus", tier: "hot", period_min: 5, cost: 1 }, { slug: "beta/Jobs", tier: "cold", period_min: 60, cost: 2 }],
    budget: 100_000 / WORKDAY_LANE.requestMs - WORKDAY_LANE.places, leaseS: 100,
  }, "every tiered tenant is offered with its period and cost; untiered ones are not");
  assertEquals(res?.status, "succeeded");
  assertEquals(store.lane, "workday");
  assert(client.posts.every((p) => p.url.includes("beta.wd5")), "only the claimed tenant is searched");
  assertEquals(client.posts.map((p) => p.body.searchText), tierQueries("cold", 1));
  assertEquals(store.released, 1);
});

Deno.test("with nothing claimed the queue starts no run", async () => {
  const client = new WorkdayClient([], {});
  const store = new QueueStore([]);
  assertEquals(await runWorkdayLane({ client, config: {}, store, tenants: [ACME_WD], budgetMs: 100_000 }), null);
  assertEquals(store.started, null);
  assertEquals(client.posts.length, 0);
});

Deno.test("the queue releases its lease when the run fails", async () => {
  const store = new QueueStore([{ slug: "acme/Campus", sweeps: 0 }], new Error("db down"));
  await assertRejects(() => runWorkdayLane({ client: new WorkdayClient([], {}), config: {}, store, tenants: [ACME_WD], budgetMs: 100_000 }));
  assertEquals(store.released, 1);
  assertEquals(store.finished?.status, "failed");
});

Deno.test("the queue caps detail fetches per call", async () => {
  const jobs = Array.from({ length: 5 }, (_, i) => wdJob(`R${i}`, `Data Analyst Co-op ${i}`, "2 Locations"));
  const client = new WorkdayClient(jobs, {});
  const store = new QueueStore([{ slug: "acme/Campus", sweeps: 0 }]);
  const res = await runWorkdayLane({ client, config: {}, store, today: TODAY, tenants: [ACME_WD], budgetMs: 100_000 });
  assertEquals(res?.stats.workday_places.asked, WORKDAY_LANE.places);
});

Deno.test("a call too near its worker's end claims nothing", async () => {
  const store = new QueueStore([{ slug: "acme/Campus", sweeps: 0 }]);
  assertEquals(await runWorkdayLane({ client: new WorkdayClient([], {}), config: {}, store, tenants: [ACME_WD], budgetMs: 8_000 }), null);
  assertEquals(store.asked, null);
});

Deno.test("hot tenants run one search a sweep, internship every other sweep", () => {
  const seq = Array.from({ length: 8 }, (_, i) => tierQueries("hot", i));
  assert(seq.every((q) => q.length === 1));
  assertEquals(seq.map((q) => q[0]), ["internship", "coop", "internship", "student", "internship", "new graduate", "internship", "coop"]);
  assertEquals(tierQueries("warm", 3), sweepQueries({ sweep: 3 }));
  assertEquals(new Set(seq.flat()), new Set(WORKDAY_QUERIES));
});
