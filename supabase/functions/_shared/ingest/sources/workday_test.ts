import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import { loadBoards } from "../boards.ts";
import { detailApiUrl } from "../enrich.ts";
import { type HttpClient, PoliteClient } from "../http.ts";
import { board } from "../models.ts";
import { canonicalKey } from "../normalize.ts";
import { toRecord } from "../pipeline.ts";
import { dateOf, isoformat } from "../pydt.ts";
import {
  loadWorkdayTenants, parsePostedOn, sweepQueries, WORKDAY_QUERIES, workday, workdayBoard, workdayJobUrl,
} from "./workday.ts";

const TODAY = dateOf(2026, 12, 10);
const RBC = workdayBoard({
  name: "RBC", domain: "rbc.com", host: "rbc.wd3.myworkdayjobs.com", tenant: "rbc", site: "RBCGLOBAL1", tier: "hot",
});

type Posting = { title: string; externalPath: string; locationsText: string; postedOn: string; bulletFields: string[] };
const posting = (title: string, id: string, extra: Partial<Posting> = {}): Posting => ({
  title, externalPath: `/job/TORONTO-Ontario-Canada/${title.replace(/\W+/g, "-")}_${id}`, locationsText: "TORONTO, Ontario, Canada",
  postedOn: "Posted Today", bulletFields: [id], ...extra,
});

/** A client that answers each search term from a table and records every request it sees. */
function fakeClient(byQuery: Record<string, Posting[]>) {
  const calls: { url: string; body: { searchText: string; limit: number; offset: number; appliedFacets: unknown } }[] = [];
  const client: HttpClient = {
    getJson: () => Promise.reject(new Error("no GET expected")),
    getText: () => Promise.reject(new Error("no GET expected")),
    resolve: (u) => Promise.resolve(u),
    // deno-lint-ignore no-explicit-any
    postJson: (url: string, body: any) => {
      calls.push({ url, body });
      return Promise.resolve({ total: 99, jobPostings: byQuery[body.searchText] ?? [] });
    },
  };
  return { client, calls };
}

Deno.test("sends the CXS search body and builds the public URL", async () => {
  const { client, calls } = fakeClient({ internship: [posting("Software Developer Intern", "R-1")] });
  const out = await workday(client, RBC, { today: TODAY });
  assertEquals(calls[0].url, "https://rbc.wd3.myworkdayjobs.com/wday/cxs/rbc/RBCGLOBAL1/jobs");
  assertEquals(calls[0].body, { limit: 20, offset: 0, searchText: "internship", appliedFacets: {} });
  assertEquals(out.length, 1);
  assertEquals(out[0].job_url, "https://rbc.wd3.myworkdayjobs.com/RBCGLOBAL1/job/TORONTO-Ontario-Canada/Software-Developer-Intern_R-1");
  assertEquals(out[0].source, "workday");
  assertEquals(out[0].source_id, "R-1");
  assertEquals(out[0].company_name, "RBC");
  assertEquals(out[0].company_domain, "rbc.com");
  assertEquals(out[0].locations, ["TORONTO, Ontario, Canada"]);
  assertEquals(out[0].description_html, null);
});

Deno.test("the poller's URL gives the key normalize derives, and enrich can fetch its detail", async () => {
  const { client } = fakeClient({
    internship: [posting("Software Developer Intern", "R-0000194658"), posting("Data Analyst Co-op", "R-0000192549-1")],
  });
  for (const p of await workday(client, RBC, { today: TODAY })) {
    const id = p.job_url.split("_").pop()!.toLowerCase();
    assertEquals(canonicalKey(p.job_url), `workday:rbc:${id}`);
    assertEquals(canonicalKey(p.job_url), canonicalKey(workdayJobUrl("rbc.wd3.myworkdayjobs.com", "RBCGLOBAL1", p.job_url.split("RBCGLOBAL1")[1])));
    // The detail path is the CXS path for the same posting, with or without a locale in the page URL.
    const api = detailApiUrl(p.job_url);
    assertEquals(api, `https://rbc.wd3.myworkdayjobs.com/wday/cxs/rbc/RBCGLOBAL1${p.job_url.split("RBCGLOBAL1")[1]}`);
    assertEquals(detailApiUrl(p.job_url.replace("/RBCGLOBAL1/", "/en-US/RBCGLOBAL1/")), api);
  }
});

Deno.test("the same posting from a Simplify link and from the poller share one key", () => {
  const fromList = "https://rbc.wd3.myworkdayjobs.com/en-US/RBCGLOBAL1/job/TORONTO-Ontario-Canada/Software-Developer-Intern_R-0000194658?utm_source=Simplify";
  const fromPoller = workdayJobUrl("rbc.wd3.myworkdayjobs.com", "RBCGLOBAL1", "/job/TORONTO-Ontario-Canada/Software-Developer-Intern_R-0000194658");
  assertEquals(canonicalKey(fromList), canonicalKey(fromPoller));
  assertEquals(canonicalKey(fromPoller), "workday:rbc:r-0000194658");
});

Deno.test("results are deduplicated across the sweep's queries", async () => {
  const same = posting("Software Developer Intern", "R-1");
  const { client, calls } = fakeClient({
    internship: [same, posting("QA Intern", "R-2")],
    coop: [same, posting("Developer Co-op", "R-3")],
  });
  const out = await workday(client, RBC, { today: TODAY });
  assertEquals(calls.length, 2);
  assertEquals(out.map((p) => p.source_id), ["R-1", "R-2", "R-3"]);
});

Deno.test("a sweep sends at most two requests per tenant and rotates through the search terms", async () => {
  const seen: string[][] = [];
  for (let sweep = 0; sweep < 4; sweep++) {
    const { client, calls } = fakeClient({});
    await workday(client, RBC, { sweep, today: TODAY });
    assert(calls.length <= 2, `sweep ${sweep} sent ${calls.length} requests`);
    seen.push(calls.map((c) => c.body.searchText));
  }
  assertEquals(seen[0], ["internship", "coop"]);
  assertEquals(seen[1], ["student", "new graduate"]);
  assertEquals(seen[2], seen[0]);
  assertEquals(new Set(seen.flat()), new Set(WORKDAY_QUERIES));
  // Asking for more is the caller's choice, never the default.
  const { client, calls } = fakeClient({});
  await workday(client, RBC, { maxRequests: 4, today: TODAY });
  assertEquals(calls.length, 4);
});

Deno.test("sweepQueries drops blanks and repeats and never exceeds the cap", () => {
  assertEquals(sweepQueries({ queries: ["a", " a ", "", "b", "c"], maxRequests: 2 }), ["a", "b"]);
  assertEquals(sweepQueries({ queries: ["a", "b", "c"], maxRequests: 2, sweep: 1 }), ["c", "a"]);
  assertEquals(sweepQueries({ queries: ["a"], maxRequests: 2 }), ["a"]);
});

Deno.test("posted-on text becomes a date-only timestamp, or nothing", () => {
  const iso = (t: string) => {
    const d = parsePostedOn(t, TODAY);
    return d && isoformat(d);
  };
  assertEquals(iso("Posted Today"), "2026-12-10T00:00:00+00:00");
  assertEquals(iso("Posted Yesterday"), "2026-12-09T00:00:00+00:00");
  assertEquals(iso("Posted 3 Days Ago"), "2026-12-07T00:00:00+00:00");
  assertEquals(iso("Posted 1 Day Ago"), "2026-12-09T00:00:00+00:00");
  assertEquals(iso("Posted 30+ Days Ago"), null);
  assertEquals(iso(""), null);
  assertEquals(parsePostedOn(undefined, TODAY), null);
});

Deno.test("a student role flows through the shared pipeline; a non-student role does not", async () => {
  const { client } = fakeClient({
    internship: [
      posting("Software Developer Intern (Summer 2027)", "R-1"),
      posting("Senior Branch Manager", "R-2"),
      posting("Intern", "R-3", { locationsText: "London, United Kingdom" }),
    ],
  });
  const kept = (await workday(client, RBC, { today: TODAY })).map((p) => toRecord(p, TODAY)).filter((r) => r);
  assertEquals(kept.length, 1);
  assertEquals(kept[0]!.job_url_canonical, "workday:rbc:r-1");
  assertEquals(kept[0]!.source, "workday");
});

Deno.test("a board without host, tenant and site is an error, and a failed search fails the board", async () => {
  const { client } = fakeClient({});
  await assertRejects(() => workday(client, board({ company: "X", ats: "workday", slug: "x" })), Error, "needs host");
  const failing: HttpClient = { ...client, postJson: () => Promise.reject(new Error("HTTP 429")) };
  await assertRejects(() => workday(failing, RBC), Error, "429");
});

Deno.test("tenant and boards.yaml entries become boards with a tenant/site slug", () => {
  const [t] = loadWorkdayTenants(`tenants:
- name: RBC
  domain: rbc.com
  host: rbc.wd3.myworkdayjobs.com
  tenant: rbc
  site: RBCGLOBAL1
  tier: hot
`);
  assertEquals(t, { ...RBC });
  assertEquals(t.slug, "rbc/RBCGLOBAL1");
  const [b] = loadBoards(`boards:
- company: RBC
  ats: workday
  host: rbc.wd3.myworkdayjobs.com
  tenant: rbc
  site: RBCGLOBAL1
- company: Other
  ats: greenhouse
  slug: other
`);
  assertEquals([b.ats, b.slug, b.host], ["workday", "rbc/RBCGLOBAL1", "rbc.wd3.myworkdayjobs.com"]);
});

Deno.test("PoliteClient POSTs JSON, retries a 429, and paces Workday hosts together", async () => {
  const requests: { url: string; method?: string; body?: unknown; type?: string | null }[] = [];
  const sleeps: number[] = [];
  const replies = [new Response("", { status: 429 }), Response.json({ total: 0, jobPostings: [] })];
  const client = new PoliteClient({
    fetch: (url, init) => {
      requests.push({
        url: String(url), method: init?.method, body: init?.body, type: new Headers(init?.headers).get("content-type"),
      });
      return Promise.resolve(replies.shift()!);
    },
    sleep: (s) => {
      sleeps.push(s);
      return Promise.resolve();
    },
  });
  const out = await client.postJson("https://rbc.wd3.myworkdayjobs.com/wday/cxs/rbc/S/jobs", { searchText: "x" });
  assertEquals(out, { total: 0, jobPostings: [] });
  assertEquals(requests.length, 2);
  assertEquals(requests[0].method, "POST");
  assertEquals(requests[0].body, '{"searchText":"x"}');
  assertEquals(requests[0].type, "application/json");
  assertEquals(sleeps, [5, 2]); // 429 backoff, then the 2 s Workday spacing after the success
});
