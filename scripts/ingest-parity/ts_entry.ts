// Run the TypeScript ingest over the recorded fixtures and print the result as JSON.
//   deno run --allow-read scripts/ingest-parity/ts_entry.ts
// The fetchers, list parsers and normalize() run unchanged against a client that serves the
// recorded responses. The Python twin is py_entry.py; run.py diffs the two outputs.

import {
  type Board, canonicalKey, cleanUrl, companyKey, dateOf, disciplines, domainFromUrl, extractTerms, FETCHERS, fetchList,
  type GetOptions, htmlToMarkdown, type HttpClient, isNewGradRole, isStudentRole, isTrackedRole, jobType, knownDomains,
  knownSizes, LISTS, NotFound, normalize, parseLocations, parseStatedPay, type RawPosting, requirements,
  sizeFromOpenings, smartrecruitersDetail, toRecord,
} from "../../supabase/functions/_shared/ingest/mod.ts";
import { fixtureKey } from "./fixture-key.ts";

const FIX = new URL("./fixtures/", import.meta.url);
const TODAY = dateOf(2026, 12, 10);

// deno-lint-ignore no-explicit-any
type Json = any;

class FixtureClient implements HttpClient {
  constructor(private responses: Record<string, Json>) {}
  private lookup(url: string, opts?: GetOptions): Json {
    const key = fixtureKey(url, opts?.params);
    if (!(key in this.responses)) throw new NotFound(key);
    return this.responses[key];
  }
  getJson(url: string, opts?: GetOptions) {
    return Promise.resolve(this.lookup(url, opts));
  }
  getText(url: string, opts?: GetOptions) {
    return Promise.resolve(String(this.lookup(url, opts)));
  }
  postJson(): Promise<Json> {
    return Promise.reject(new Error("POST is not recorded for the Python parity fixtures"));
  }
  resolve(url: string) {
    return Promise.resolve(url);
  }
}

async function readJson(path: string): Promise<Json> {
  return JSON.parse(await Deno.readTextFile(new URL(path, FIX)));
}

const postings: RawPosting[] = [];
const files: string[] = [];
for await (const entry of Deno.readDir(new URL("ats/", FIX))) files.push(entry.name);
for (const name of files.sort()) {
  const fx = await readJson(`ats/${name}`);
  const board: Board = fx.board;
  const client = new FixtureClient(fx.responses);
  const found = await FETCHERS[board.ats](client, board);
  if (board.size == null) {
    const size = sizeFromOpenings(board, found.length);
    for (const p of found) p.company_size = size;
  }
  const detailed = found.filter((p) => p.detail_ref && toRecord(structuredClone(p), TODAY));
  await Promise.allSettled(detailed.map((p) => smartrecruitersDetail(client, p)));
  postings.push(...found);
}
{
  const responses: Record<string, string> = {};
  for (const src of LISTS) {
    const file = src.format === "simplify-json" ? `lists/${src.name}.json` : `lists/${src.name}.md.txt`;
    responses[src.url] = await Deno.readTextFile(new URL(file, FIX));
  }
  const client = new FixtureClient(
    Object.fromEntries(
      Object.entries(responses).map(([u, t]) => [u, LISTS.find((l) => l.url === u)!.format === "simplify-json" ? JSON.parse(t) : t]),
    ),
  );
  for (const src of LISTS) postings.push(...await fetchList(client, src));
}

const cfg = {
  boardsYaml: await Deno.readTextFile(new URL("../../ingest/boards.yaml", import.meta.url)),
  seedsYaml: await Deno.readTextFile(new URL("../../ingest/seeds.yaml", import.meta.url)),
};
const sizes = knownSizes(cfg), domains = knownDomains(cfg);
for (const p of postings) {
  p.company_size = sizes.get(companyKey(p.company_name)) ?? p.company_size;
  p.company_domain = p.company_domain || domains.get(companyKey(p.company_name)) || null;
}

const out = normalize(postings, TODAY);
const records = [...out.records].sort((a, b) => a.job_url_canonical < b.job_url_canonical ? -1 : 1);

// Field-level sweeps over every raw posting and the synthetic samples.
const synthetic = await readJson("synthetic.json");
const titles: string[] = [...new Set<string>([...postings.map((p) => p.title), ...synthetic.titles])];
const locs: string[] = [...new Set<string>([...postings.flatMap((p) => p.locations), ...synthetic.locations])];
const htmls: string[] = [...new Set<string>([...postings.map((p) => p.description_html ?? "").filter(Boolean), ...synthetic.html])];
const urls: string[] = [...new Set<string>([...postings.map((p) => p.job_url), ...synthetic.urls])];
const pays: string[] = synthetic.pay;
const mds: string[] = htmls.map((h) => htmlToMarkdown(h) ?? "");

const sweeps = {
  titles: titles.map((t) => [t, isStudentRole(t), isNewGradRole(t), isTrackedRole(t), jobType(t), disciplines(t), extractTerms(t)]),
  locations: locs.map((l) => [l, parseLocations([l]).map((x) => [x.city, x.province, x.remote, x.hybrid]), parseLocations([l], "CA").map((x) => [x.city, x.province, x.remote, x.hybrid])]),
  urls: urls.map((u) => [u, cleanUrl(u), canonicalKey(u), domainFromUrl(u)]),
  markdown: htmls.map((h) => [h, htmlToMarkdown(h)]),
  pay: [...pays, ...mds].map((t) => [t, parseStatedPay(t)]),
  requirements: htmls.map((h) => [h, requirements(htmlToMarkdown(h) ?? "")]),
};

// Stored postings (PARITY_STORED: a JSON list of jobs rows), re-parsed like py_entry.py does.
const storedPath = Deno.env.get("PARITY_STORED");
if (storedPath) {
  const rows: Json[] = JSON.parse(await Deno.readTextFile(storedPath));
  // deno-lint-ignore no-explicit-any
  (sweeps as any).stored = rows.map((r) => [
    r.key, isStudentRole(r.title), isNewGradRole(r.title), isTrackedRole(r.title),
    jobType(r.title, r.description_md ?? ""), disciplines(r.title), extractTerms(r.title),
    canonicalKey(r.job_url), parseLocations(r.locations ?? []).map((x) => [x.city, x.province, x.remote, x.hybrid]),
    parseStatedPay(r.description_md), requirements(r.description_md ?? ""),
    extractTerms((r.description_md ?? "").slice(0, 4000)),
  ]);
}

console.log(JSON.stringify({ postings: postings.length, closed_keys: [...out.closed_keys].sort(), records, sweeps }));
