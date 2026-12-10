// Port of the source, board, pipeline, enrichment-budget and alert cases in ingest/tests/test_parsing.py.

import { assert, assertEquals, assertFalse, assertRejects } from "jsr:@std/assert@1";
import { notifications } from "./alerts.ts";
import { boardFromUrl, companyKey, knownDomains, knownSizes, sizeFromOpenings } from "./boards.ts";
import { enrich } from "./enrich.ts";
import { type HttpClient, HttpStatusError, PoliteClient } from "./http.ts";
import { board, type RawPosting, rawPosting } from "./models.ts";
import { normalize } from "./pipeline.ts";
import { dateOf, fromTimestamp } from "./pydt.ts";
import { parseMarkdownTable, parseSimplify } from "./sources/lists.ts";

const TODAY = dateOf(2026, 10, 27);

const README = `
| Company | Role | Location | Apply | Date Posted |
|--------|------|----------|:-----:|--------------|
| SOTI | Software Developer Intern, Server (Summer 2027) | Mississauga, ON | [![Apply](https://img.shields.io/badge/-Apply-blue)](https://soti.wd3.myworkdayjobs.com/SOTI/job/Miss/Dev_R10647) | Oct 26, 2026 |
| ↳ | Systems Intern (Summer 2027) | Vancouver, BC | Closed\u{1F512} | Oct 23, 2026 |
| Boson Ai | MScAC Intern &amp; Research | Toronto, ON<br>Remote in Canada | [Apply](https://jobs.lever.co/bosonai/3b66f322-55eb-4c4b-9b36-028dfcdd85e9/apply) | Oct 23, 2026 |
`;

Deno.test("markdown table", () => {
  const rows = parseMarkdownTable(README, "canadian-tech-internships");
  assertEquals(rows.map((r) => r.company_name), ["SOTI", "Boson Ai"]); // closed row without a link is skipped
  assert(rows[0].job_url.startsWith("https://soti.wd3"));
  assertEquals(rows[0].posted_at, { y: 2026, mo: 10, d: 26, h: 0, mi: 0, s: 0, us: 0, off: 0 });
  assertEquals(rows[1].locations, ["Toronto, ON; Remote in Canada"]);
});

Deno.test("simplify mapping", () => {
  const [p] = parseSimplify([{
    id: "abc", company_name: "Acme", title: "SWE Intern", active: false, terms: ["Fall 2027", "N/A"],
    date_posted: 1793150868, url: "https://x.com/1", locations: ["Toronto, ON, Canada"], category: "Software",
    is_visible: true,
  }]);
  assert(p.term_hints.length === 1 && p.term_hints[0] === "Fall 2027" && !p.active && p.category_hint === "Software");
  assertEquals(p.posted_at, fromTimestamp(1793150868));
});

Deno.test("board from url", () => {
  assertEquals(boardFromUrl("https://job-boards.greenhouse.io/Hootsuite/jobs/1", "Hootsuite")?.slug, "hootsuite");
  assertEquals(boardFromUrl("https://boards.greenhouse.io/embed/job_app?for=acme&token=1", "Acme")?.slug, "acme");
  assertEquals(boardFromUrl("https://jobs.ashbyhq.com/cohere/abc", "Cohere")?.ats, "ashby");
  assertEquals(boardFromUrl("https://example.com/jobs/1", "X"), null);
  assertEquals(boardFromUrl("https://acme.recruitee.com/o/intern", "Acme")?.slug, "acme");
});

// --- pipeline ---

const p = (kw: Partial<RawPosting> = {}): RawPosting =>
  rawPosting({
    source: "simplify", source_id: "1", company_name: "Acme", title: "Software Engineer Intern",
    job_url: "https://boards.greenhouse.io/acme/jobs/111", locations: ["Toronto, ON"], ...kw,
  });

Deno.test("same posting from list and ats merges into one row", () => {
  const ats = p({
    source: "greenhouse", source_id: "111", job_url: "https://job-boards.greenhouse.io/acme/jobs/111",
    description_html: "<p>" + "Real description from the employer's board. ".repeat(3) + "</p>",
  });
  const listed = p({ term_hints: ["Summer 2027"], job_url: "https://boards.greenhouse.io/acme/jobs/111?utm_source=Simplify" });
  const [row] = normalize([listed, ats], TODAY).records;
  assertEquals(row.source, "greenhouse");
  assertEquals(row.terms, ["S2027"]); // term known only to the list survives the merge
  assert(row.description_md.includes("Real description"));
  assertEquals(row.job_url_canonical, "greenhouse:111");
  assert(row.list_seen); // a list carried it, so the lead-time stamp is set
  const [solo] = normalize([ats], TODAY).records;
  assertFalse(solo.list_seen);
});

Deno.test("filters and closed postings", () => {
  const rows = normalize([
    p({ title: "Senior Engineer", job_url: "https://x.com/a" }),
    p({ locations: ["Seattle, WA"], job_url: "https://x.com/b" }),
    p({ title: "SWE Intern (Fall 2026)", job_url: "https://x.com/c" }), // term already started
    p({ job_url: "https://x.com/d", posted_at: { y: 2026, mo: 1, d: 1, h: 0, mi: 0, s: 0, us: 0, off: 0 } }), // stale
    p({ job_url: "https://x.com/e", active: false }),
    p({ title: "SWE Intern (Summer 2027)", job_url: "https://x.com/f" }),
  ], TODAY);
  assertEquals(rows.records.map((r) => r.job_url), ["https://x.com/f"]);
  assertEquals(rows.closed_keys, new Set(["x.com/e"]));
});

Deno.test("reposted requisitions collapse", () => {
  const rows = normalize([
    p({ job_url: "https://careers.amd.com/jobs/1" }),
    p({ job_url: "https://careers.amd.com/jobs/2" }),
    p({ job_url: "https://careers.amd.com/jobs/3", locations: ["Markham, ON"] }),
  ], TODAY).records;
  assertEquals(rows.map((r) => r.city).sort(), ["Markham", "Toronto"]);
});

Deno.test("pay is never invented", () => {
  const [row] = normalize([p()], TODAY).records;
  assert(row.salary_min === null && row.salary_source === null);
});

Deno.test("size from openings", () => {
  const full = board({ company: "Acme", ats: "greenhouse", slug: "acme" });
  assertEquals([3, 30, 31, 300, 301].map((n) => sizeFromOpenings(full, n)), ["startup", "startup", "mid", "mid", "large"]);
  assertEquals(sizeFromOpenings(board({ company: "T", ats: "greenhouse", slug: "tenstorrentuniversity" }), 4), null);
  assertEquals(sizeFromOpenings(board({ company: "D", ats: "greenhouse", slug: "doordashcanada" }), 4), null);
  assertEquals(sizeFromOpenings(board({ company: "B", ats: "smartrecruiters", slug: "BoschGroup" }), 4), null);
});

const cfg = {
  boardsYaml: await Deno.readTextFile(new URL("../../../../ingest/boards.yaml", import.meta.url)),
  seedsYaml: await Deno.readTextFile(new URL("../../../../ingest/seeds.yaml", import.meta.url)),
};

Deno.test("known sizes override by company name", () => {
  const sizes = knownSizes(cfg);
  assertEquals(sizes.get(companyKey("Tenstorrent")), "mid");
  assertEquals(sizes.get(companyKey("Bosch Group")), "large");
});

Deno.test("known domains cover list-found boards", () => {
  const domains = knownDomains(cfg);
  assertEquals(domains.get(companyKey("Tenstorrent")), "tenstorrent.com"); // boards.yaml
  assertEquals(domains.get(companyKey("Huawei")), "huawei.com"); // seeds.yaml company_domains
});

Deno.test("company domain is shared across a company's postings", () => {
  const rows = normalize([
    p({ title: "SWE Intern (Summer 2027)", job_url: "https://boards.greenhouse.io/acme/jobs/1" }),
    p({ title: "Data Intern (Summer 2027)", job_url: "https://careers.acme.ca/jobs/2" }),
  ], TODAY).records;
  assertEquals(new Set(rows.map((r) => r.company_domain)), new Set(["acme.ca"]));
});

Deno.test("French postings are tracked (Unicode word boundaries)", () => {
  const rows = normalize([
    p({ title: "Stagiaire en génie logiciel (Été 2027)", job_url: "https://x.com/fr1", locations: ["Montréal, QC"] }),
    p({ title: "Stage - Développeur (Hiver 2027)", job_url: "https://x.com/fr2", locations: ["Québec, Québec"] }),
  ], TODAY).records;
  assertEquals(rows.map((r) => [r.term, r.city, r.province, r.job_type]), [
    ["S2027", "Montréal", "QC", "coop"],
    ["W2027", null, "QC", "internship"],
  ]);
});

// --- enrichment budget and http ---

Deno.test("enrich budget defers slow sites and keeps finished ones", async () => {
  const client: HttpClient = {
    async getJson(url: string) {
      if (url.includes("slow")) await new Promise((r) => setTimeout(r, 400));
      return { jobPostingInfo: { jobDescription: "<p>" + "Build tools for our co-op team. ".repeat(3) + "</p>" } };
    },
    getText: () => Promise.reject(new Error("unused")),
    postJson: () => Promise.reject(new Error("unused")),
    resolve: (u) => Promise.resolve(u),
  };
  const rec =(tenant: string, key: string) => ({
    title: "Software Intern", description_md: null, salary_source: null, posted_at: null,
    job_url: `https://${tenant}.wd3.myworkdayjobs.com/site/job/Toronto/Intern_${key}`, job_url_canonical: key,
  });
  const records = [rec("fast", "a"), rec("slow", "b"), rec("fast", "c")];
  const stats = await enrich(client, records, new Set(["c"]), { budgetS: 0.1 });
  assertEquals(stats, { filled: 1, empty: 0, not_found: 0, failed: 0, deferred: 1 });
  assert(records[0].description_md && !records[1].description_md && !records[2].description_md);
  await new Promise((r) => setTimeout(r, 500)); // the slow one finishing later must not fill its record
  assert(!records[1].description_md);
});

Deno.test("get with one attempt fails fast on 429", async () => {
  const calls: string[] = [];
  const c = new PoliteClient({
    fetch: (u) => {
      calls.push(String(u));
      return Promise.resolve(new Response(null, { status: 429 }));
    },
    sleep: () => Promise.resolve(),
  });
  await assertRejects(() => c.get("https://example.com/x", { attempts: 1 }), HttpStatusError);
  assertEquals(calls.length, 1);
});

Deno.test("polite client retries 5xx then succeeds, with User-Agent and params", async () => {
  const seen: { url: string; ua: string | null }[] = [];
  let n = 0;
  const sleeps: number[] = [];
  const c = new PoliteClient({
    fetch: (u, init) => {
      seen.push({ url: String(u), ua: new Headers(init?.headers).get("user-agent") });
      return Promise.resolve(n++ === 0 ? new Response(null, { status: 503 }) : Response.json({ ok: 1 }));
    },
    sleep: (s) => {
      sleeps.push(s);
      return Promise.resolve();
    },
  });
  assertEquals(await c.getJson("https://apply.workable.com/api/x", { params: { details: "true" } }), { ok: 1 });
  assertEquals(seen[0].url, "https://apply.workable.com/api/x?details=true");
  assert(seen[0].ua?.startsWith("TrackrJobsBot/1.0"));
  assertEquals(sleeps, [5, 1.5]); // backoff 5 s, then the host's 1.5 s pacing
});

// --- alerts ---

Deno.test("alerts group per device", () => {
  const row = (ep: string, i: number) => ({
    endpoint: ep, p256dh: "k", auth: "a", job_id: i, title: `Intern ${i}`, company_name: `Co${i}`, place: "Toronto",
  });
  const out = notifications([row("e1", 1), row("e1", 2), row("e2", 3), row("e2", 4), row("e2", 5)]);
  const e1 = out.filter(([s]) => s.endpoint === "e1").map(([, pl]) => pl);
  const e2 = out.filter(([s]) => s.endpoint === "e2").map(([, pl]) => pl);
  assertEquals(e1.map((pl) => pl.url.split("/").pop()), ["1", "2"]); // few matches: one push each
  assert(e2.length === 1 && e2[0].title === "3 new postings match you"); // many: one summary
  assertEquals(e2[0].body, "Co3, Co4, Co5");
});
