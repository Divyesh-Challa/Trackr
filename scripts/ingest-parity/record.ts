// Record raw responses from live public job boards and the GitHub lists as parity fixtures.
//
//   deno run --allow-net --allow-read --allow-write scripts/ingest-parity/record.ts
//
// Uses the ingest's own polite client (same User-Agent and per-host pacing), picks the boards in
// ingest/boards.yaml that list the most Canadian student roles for each ATS, and keeps those
// roles plus a handful of ordinary postings so the saved files stay small. A fixture is one JSON
// file: { board, recorded_at, responses: { "<url?sorted params>": <body> } }.

import {
  type Board, board, FETCHERS, type GetOptions, type HttpClient, isTrackedRole, LISTS, loadBoards, parseLocations,
  PoliteClient, smartrecruitersDetail,
} from "../../supabase/functions/_shared/ingest/mod.ts";
import { fixtureKey } from "./fixture-key.ts";

const OUT = new URL("./fixtures/", import.meta.url);
const KEEP_OTHER = 12; // ordinary (non-student) postings kept per board, to exercise the filters
const KEEP_STUDENT = 60;
const CANDIDATES_PER_ATS = 40;
const BOARDS_PER_ATS = 3;

// deno-lint-ignore no-explicit-any
type Json = any;

class Recorder implements HttpClient {
  responses: Record<string, Json> = {};
  constructor(private inner: PoliteClient) {}
  async getJson(url: string, opts?: GetOptions) {
    const body = await this.inner.getJson(url, opts);
    this.responses[fixtureKey(url, opts?.params)] = body;
    return body;
  }
  async getText(url: string, opts?: GetOptions) {
    const body = await this.inner.getText(url, opts);
    this.responses[fixtureKey(url, opts?.params)] = body;
    return body;
  }
  postJson(): Promise<Json> {
    return Promise.reject(new Error("POST boards are recorded by record-workday.ts"));
  }
  resolve(url: string) {
    return this.inner.resolve(url);
  }
}

/** Where each ATS keeps its list of postings, and which field holds the title. */
const SHAPES: Record<string, { list: (d: Json) => Json[]; set: (d: Json, xs: Json[]) => void; title: string }> = {
  greenhouse: { list: (d) => d.jobs, set: (d, xs) => (d.jobs = xs), title: "title" },
  lever: { list: (d) => d, set: () => {}, title: "text" },
  ashby: { list: (d) => d.jobs, set: (d, xs) => (d.jobs = xs), title: "title" },
  workable: { list: (d) => d.jobs, set: (d, xs) => (d.jobs = xs), title: "title" },
  recruitee: { list: (d) => d.offers, set: (d, xs) => (d.offers = xs), title: "title" },
  smartrecruiters: { list: (d) => d.content, set: (d, xs) => (d.content = xs), title: "name" },
};

function trim(ats: string, data: Json): Json {
  const shape = SHAPES[ats];
  const items: Json[] = shape.list(data) ?? [];
  const student = items.filter((j) => isTrackedRole(String(j[shape.title] ?? "")));
  const other = items.filter((j) => !isTrackedRole(String(j[shape.title] ?? "")));
  const kept = [...student.slice(0, KEEP_STUDENT), ...other.slice(0, KEEP_OTHER)];
  if (ats === "lever") return kept;
  shape.set(data, kept);
  if (ats === "smartrecruiters") data.totalFound = kept.length;
  return data;
}

async function probe(client: PoliteClient, b: Board): Promise<number> {
  try {
    const rec = new Recorder(client);
    const postings = await FETCHERS[b.ats](rec, b);
    return postings.filter((p) => isTrackedRole(p.title) && parseLocations(p.locations, p.country_hint).length > 0).length;
  } catch (err) {
    console.log(`  ${b.ats}/${b.slug}: ${err}`);
    return -1;
  }
}

async function recordBoard(client: PoliteClient, b: Board) {
  const rec = new Recorder(client);
  const postings = await FETCHERS[b.ats](rec, b);
  if (b.ats === "smartrecruiters") {
    // Descriptions are fetched per posting for the ones we'd keep; record those too.
    const wanted = postings.filter((p) => isTrackedRole(p.title)).slice(0, 25);
    for (const p of wanted) await smartrecruitersDetail(rec, p).catch(() => {});
  }
  // Trim every listing response; per-posting detail responses stay as they are.
  for (const [key, body] of Object.entries(rec.responses)) {
    if (b.ats !== "smartrecruiters" || key.includes("/postings?")) rec.responses[key] = trim(b.ats, body);
  }
  const file = new URL(`ats/${b.ats}__${b.slug}.json`, OUT);
  await Deno.mkdir(new URL("ats/", OUT), { recursive: true });
  await Deno.writeTextFile(
    file,
    JSON.stringify({ board: b, recorded_at: new Date().toISOString(), responses: rec.responses }),
  );
  console.log(`  saved ${b.ats}/${b.slug}: ${postings.length} postings fetched`);
}

async function recordLists(client: PoliteClient) {
  await Deno.mkdir(new URL("lists/", OUT), { recursive: true });
  for (const src of LISTS) {
    const body = src.format === "simplify-json" ? await client.getJson(src.url) : await client.getText(src.url);
    let saved = body;
    if (src.format === "simplify-json") {
      // Keep every entry that mentions a Canadian place plus a slice of the rest.
      const canada = body.filter((x: Json) => parseLocations(x.locations ?? []).length > 0);
      const rest = body.filter((x: Json) => parseLocations(x.locations ?? []).length === 0).slice(0, 150);
      saved = [...canada, ...rest];
    }
    const ext = src.format === "simplify-json" ? "json" : "md.txt";
    const text = src.format === "simplify-json" ? JSON.stringify(saved) : String(saved);
    await Deno.writeTextFile(new URL(`lists/${src.name}.${ext}`, OUT), text);
    console.log(`  saved list ${src.name}: ${Array.isArray(saved) ? saved.length + " entries" : text.length + " chars"}`);
  }
}

if (import.meta.main) {
  const client = new PoliteClient();
  const boards = loadBoards(await Deno.readTextFile(new URL("../../ingest/boards.yaml", import.meta.url)));
  // SmartRecruiters boards come from list links in production; boards.yaml has none, so name a few.
  const extra = ["Ubisoft2", "BoschGroup", "Visa"].map((slug) => board({ company: slug, ats: "smartrecruiters", slug }));
  // Workday has no Python twin; its fixtures come from record-workday.ts.
  for (const ats of Object.keys(FETCHERS).filter((a) => a in SHAPES)) {
    const pool = [...boards, ...extra].filter((b) => b.ats === ats).slice(0, CANDIDATES_PER_ATS);
    console.log(`${ats}: probing ${pool.length} boards`);
    const scored: [Board, number][] = [];
    for (const b of pool) scored.push([b, await probe(client, b)]);
    scored.sort((a, b) => b[1] - a[1]);
    for (const [b, n] of scored.slice(0, BOARDS_PER_ATS)) {
      if (n < 0) continue;
      console.log(` ${b.slug}: ${n} tracked Canadian roles`);
      await recordBoard(client, b);
    }
  }
  console.log("lists");
  await recordLists(client);
}
