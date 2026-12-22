import { assert, assertEquals } from "jsr:@std/assert@1";
import type { GetOptions, HttpClient } from "./http.ts";
import { dateOf } from "./pydt.ts";
import { canonicalKey } from "./normalize.ts";
import { collect, shardOf } from "./run.ts";
import { sweepQueries, tierQueries, WORKDAY_QUERIES, workdayBoard } from "./sources/workday.ts";
import { type RpcClient, SupabaseStore } from "./store.ts";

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

Deno.test("shards split the boards by company and cover each exactly once", async () => {
  const names = Array.from({ length: 40 }, (_, i) => `Company ${i}`);
  const counts = [0, 0, 0, 0];
  for (const n of names) counts[shardOf(n, 4)] += 1;
  assertEquals(counts.reduce((a, b) => a + b), 40);
  assert(counts.every((c) => c > 0), "every shard gets some companies");
  assertEquals(shardOf("Acme Inc.", 4), shardOf("acme", 4), "one company's boards share a shard");

  const seen: number[] = [];
  for (let index = 0; index < 4; index++) {
    const { postings } = await collect({
      client: new FakeClient([gh(2, "Data Science Intern")]), config: { boardsYaml: BOARDS }, known: [], fast: true,
      today: TODAY, shard: { index, count: 4 },
    });
    seen.push(postings.length);
  }
  assertEquals(seen.filter((n) => n === 1).length, 1, "Acme's board is scanned by exactly one shard");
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

// Intent: production's first Edge pass failed a step when one 250-row upsert ran past the API's 8 s
// statement timeout, so each call carries at most 50 rows.
Deno.test("store upserts in calls of at most 50 rows and sums what they wrote", async () => {
  const sizes: number[] = [];
  const db: RpcClient = {
    rpc(fn, args) {
      assertEquals(fn, "ingest_upsert_jobs");
      const n = args!.p_jobs.length;
      sizes.push(n);
      return Promise.resolve({ data: [{ inserted: 1, updated: n - 1 }], error: null });
    },
  };
  const records = Array.from({ length: 120 }, (_, i) => ({ job_url_canonical: `greenhouse:acme:${i}` }));
  // deno-lint-ignore no-explicit-any
  const got = await new SupabaseStore(db).upsert(records as any);
  assertEquals(sizes, [50, 50, 20]);
  assertEquals(got, [3, 117]);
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

const wdCollect = (client: WorkdayClient, extra: Partial<Parameters<typeof collect>[0]> = {}) =>
  collect({ client, config: {}, known: [], fast: true, today: TODAY, boards: [ACME_WD], ...extra });

Deno.test("a Workday sweep places multi-site postings from their detail, once", async () => {
  const client = new WorkdayClient(
    [wdJob("R1", "Software Developer Intern", "Toronto, Ontario, Canada"), wdJob("R2", "Data Analyst Co-op", "3 Locations"),
      wdJob("R3", "Senior Manager", "2 Locations")],
    { "_R2": { jobPostingInfo: { location: "Toronto, Ontario, Canada", additionalLocations: ["Montreal, Quebec, Canada", "Austin, Texas, United States of America"], jobDescription: "<p>Summer 2027 co-op.</p>" } } },
  );
  const { postings, stats } = await wdCollect(client);
  assertEquals(postings.length, 2, "the placed co-op is kept beside the single-site intern role");
  assertEquals(client.gets.length, 1, "only the student posting without places got a detail fetch");
  assertEquals(stats.workday_places, { asked: 1, failed: 0 });

  // Next sweep: the posting is already stored, so no second detail fetch.
  const again = new WorkdayClient(client["results"], client["details"]);
  const skipKeys = new Set(postings.map((p) => canonicalKey(p.job_url)));
  await wdCollect(again, { skipKeys });
  assertEquals(again.gets.length, 0);
});

Deno.test("a failed detail fetch records why", async () => {
  const client = new WorkdayClient([wdJob("R2", "Data Analyst Co-op", "3 Locations")], {});
  const { stats } = await wdCollect(client);
  assertEquals(stats.workday_places.failed, 1);
  assert(String(stats.workday_places.error).includes("no detail for"));
});

Deno.test("a board's own sweep number sets its Workday keyword rotation", async () => {
  const client = new WorkdayClient([], {});
  await wdCollect(client, { sweepOf: () => 1 });
  assertEquals(client.posts.map((p) => p.body.searchText), tierQueries("hot", 1));
});

Deno.test("detail fetches per sweep are capped by placeMax", async () => {
  const jobs = Array.from({ length: 5 }, (_, i) => wdJob(`R${i}`, `Data Analyst Co-op ${i}`, "2 Locations"));
  const { stats } = await wdCollect(new WorkdayClient(jobs, {}), { placeMax: 2 });
  assertEquals(stats.workday_places.asked, 2);
});

Deno.test("hot tenants run one search a sweep, internship every other sweep", () => {
  const seq = Array.from({ length: 8 }, (_, i) => tierQueries("hot", i));
  assert(seq.every((q) => q.length === 1));
  assertEquals(seq.map((q) => q[0]), ["internship", "coop", "internship", "student", "internship", "new graduate", "internship", "coop"]);
  assertEquals(tierQueries("warm", 3), sweepQueries({ sweep: 3 }));
  assertEquals(new Set(seq.flat()), new Set(WORKDAY_QUERIES));
});
