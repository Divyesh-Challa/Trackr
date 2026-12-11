// Record one SuccessFactors feed and one Phenom site as trimmed fixtures.
//
//   deno run --allow-net --allow-read --allow-write scripts/ingest-parity/record-employers.ts
//
// Files in fixtures/employers/: { board, recorded_at, responses }. A GET is keyed by its URL, a
// POST by `postKey(url, body)`. The feed and the search results are cut down to a handful of
// postings (every student title, plus a few others) and long descriptions are shortened, so the
// fixtures stay small. The Python ingest has no such sources, so only the Deno tests read them.

import {
  employerBoard, type GetOptions, type HttpClient, isTrackedRole, parseSuccessFactorsFeed, phenom, PHENOM_QUERIES, PoliteClient,
  type PostOptions, successfactors, todayUtc,
} from "../../supabase/functions/_shared/ingest/mod.ts";
import { postKey } from "./fixture-key.ts";

const OUT = new URL("./fixtures/employers/", import.meta.url);
const PICK = ["Scotiabank", "Bell"];
const OTHERS = 3; // non-student postings kept per response
const DESCRIPTION_CHARS = 1200;

// deno-lint-ignore no-explicit-any
type Json = any;

class Recorder implements HttpClient {
  responses: Record<string, Json> = {};
  constructor(private inner: PoliteClient) {}
  async getJson(url: string, opts?: GetOptions) {
    const body = await this.inner.getJson(url, opts);
    this.responses[url] = body;
    return body;
  }
  async getText(url: string, opts?: GetOptions) {
    const body = await this.inner.getText(url, opts);
    this.responses[url] = body;
    return body;
  }
  async postJson(url: string, body: unknown, opts?: PostOptions) {
    const res = await this.inner.postJson(url, body, opts);
    this.responses[postKey(url, body)] = res;
    return res;
  }
  resolve(url: string) {
    return Promise.resolve(url);
  }
}

/** Cut a string without leaving half an entity at the end. */
function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const amp = cut.lastIndexOf("&");
  return amp > cut.lastIndexOf(";") ? cut.slice(0, amp) : cut;
}

/** The feed with the first student items and a few others, descriptions shortened. */
function trimFeed(xml: string): string {
  const head = xml.slice(0, xml.indexOf("<item>"));
  const items = [...xml.matchAll(/<item>[\s\S]*?<\/item>/g)].map((m) => m[0]);
  const title = (it: string) => /<title>([\s\S]*?)<\/title>/.exec(it)?.[1] ?? "";
  const student = items.filter((it) => isTrackedRole(title(it).replace(/&amp;/g, "&")));
  const rest = items.filter((it) => !student.includes(it)).slice(0, OTHERS);
  const short = (it: string) =>
    it.replace(/(<description>)([\s\S]*?)(<\/description>)/, (_m, a, body, c) => {
      const cdata = /^<!\[CDATA\[([\s\S]*?)(?:\]\]>)?$/.exec(body);
      return `${a}<![CDATA[${clip(cdata ? cdata[1] : body, DESCRIPTION_CHARS)}]]>${c}`;
    });
  // Every Canadian student title, plus a few from other countries: the adapter has to drop those.
  const canadian = student.filter((it) => /<g:location>[^<]*, CA(?:, [^<]*)?<\/g:location>/.test(it));
  const foreign = student.filter((it) => !canadian.includes(it)).slice(0, 3);
  return `${head}${[...canadian, ...foreign, ...rest].map(short).join("")}</channel></rss>`;
}

const KEEP = [
  "title", "location", "multi_location", "country", "locale", "jobSeqNo", "jobId", "reqId", "postedDate", "dateCreated",
];

function trimPhenom(res: Json): Json {
  const data = res.refineSearch.data;
  const jobs: Json[] = data.jobs ?? [];
  const student = jobs.filter((j) => isTrackedRole(j.title));
  const rest = jobs.filter((j) => !student.includes(j)).slice(0, OTHERS);
  const slim = (j: Json) => {
    const o: Json = Object.fromEntries(KEEP.filter((k) => k in j).map((k) => [k, j[k]]));
    o.description = clip(String(j.description ?? ""), DESCRIPTION_CHARS);
    return o;
  };
  return { refineSearch: { status: res.refineSearch.status, hits: res.refineSearch.hits, totalHits: res.refineSearch.totalHits, data: { jobs: [...student, ...rest].map(slim) } } };
}

if (import.meta.main) {
  const client = new PoliteClient();
  const yaml = await Deno.readTextFile(new URL("../../ingest/employer_sources.yaml", import.meta.url));
  const { parse } = await import("jsr:@std/yaml@1.0.5");
  // deno-lint-ignore no-explicit-any
  const entries = ((parse(yaml) as any).employers as Json[]).filter((e) => PICK.includes(e.name));
  await Deno.mkdir(OUT, { recursive: true });
  for (const e of entries) {
    const b = employerBoard(e);
    const rec = new Recorder(client);
    const found = b.ats === "successfactors"
      ? await successfactors(rec, b)
      : [...(await phenom(rec, b, { sweep: 0 })), ...(await phenom(rec, b, { sweep: 1 }))];
    for (const [k, v] of Object.entries(rec.responses)) rec.responses[k] = b.ats === "successfactors" ? trimFeed(v) : trimPhenom(v);
    const name = `${b.ats}__${b.host}.json`;
    await Deno.writeTextFile(
      new URL(name, OUT),
      JSON.stringify({ board: b, today: todayUtc(), queries: PHENOM_QUERIES, recorded_at: new Date().toISOString(), responses: rec.responses }, null, 1),
    );
    const kept = b.ats === "successfactors" ? parseSuccessFactorsFeed(rec.responses[`https://${b.host}/sitemap.xml`], b).length : found.length;
    console.log(`saved ${name}: ${found.length} postings seen, ${kept} in the fixture, ${Object.keys(rec.responses).length} responses`);
  }
}
