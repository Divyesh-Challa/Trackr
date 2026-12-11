// The employer adapters against responses recorded from Scotiabank (SuccessFactors) and Bell (Phenom)
// by scripts/ingest-parity/record-employers.ts.

import { assert, assertEquals } from "jsr:@std/assert@1";
import type { GetOptions, HttpClient } from "../http.ts";
import { NotFound } from "../http.ts";
import type { Board } from "../models.ts";
import { canonicalKey } from "../normalize.ts";
import { toRecord } from "../pipeline.ts";
import { phenom, PHENOM_MAX_REQUESTS, successfactors } from "./employers.ts";

const DIR = new URL("../../../../../scripts/ingest-parity/fixtures/employers/", import.meta.url);

// deno-lint-ignore no-explicit-any
type Json = any;
interface Fixture {
  board: Board;
  today: number;
  responses: Record<string, Json>;
}

const load = (name: string): Fixture => JSON.parse(Deno.readTextFileSync(new URL(name, DIR)));
const SF = load("successfactors__jobs.scotiabank.com.json");
const PH = load("phenom__jobs.bell.ca.json");

class FixtureClient implements HttpClient {
  requests: string[] = [];
  constructor(private responses: Record<string, Json>) {}
  postJson(url: string, body: unknown) {
    const key = `POST ${url} ${JSON.stringify(body)}`;
    this.requests.push(key);
    return key in this.responses ? Promise.resolve(this.responses[key]) : Promise.reject(new NotFound(key));
  }
  getText(url: string, _opts?: GetOptions) {
    this.requests.push(url);
    return url in this.responses ? Promise.resolve(this.responses[url] as string) : Promise.reject(new NotFound(url));
  }
  getJson = () => Promise.reject(new Error("unused"));
  resolve = (u: string) => Promise.resolve(u);
}

Deno.test("Scotiabank feed: Canadian student roles come through with stable keys, foreign ones are dropped", async () => {
  const client = new FixtureClient(SF.responses);
  const found = await successfactors(client, SF.board);
  assertEquals(client.requests, ["https://jobs.scotiabank.com/sitemap.xml"]);
  assertEquals(found.length, 3);
  for (const p of found) {
    assertEquals(p.source, "successfactors");
    assertEquals(p.company_name, "Scotiabank");
    assert(p.source_id && /^\d+$/.test(p.source_id), String(p.source_id));
    assert(p.locations[0].endsWith(", Canada"), p.locations[0]);
    assert(!p.title.endsWith(")") || !/, CA/.test(p.title), `location left in title: ${p.title}`);
    assertEquals(canonicalKey(p.job_url), `successfactors:jobs.scotiabank.com:${p.source_id}`);
    assert(p.description_html && p.description_html.includes("<"), "description missing");
  }
  assert(found.some((p) => p.title.includes("Co-op")));
});

Deno.test("Scotiabank feed: the pipeline keeps the Canadian student roles", async () => {
  const found = await successfactors(new FixtureClient(SF.responses), SF.board);
  const records = found.map((p) => toRecord(p, SF.today)).filter((r) => r !== null);
  assert(records.length >= 1, "the pipeline kept nothing");
  for (const r of records) assertEquals(r.source, "successfactors");
});

Deno.test("Bell: two searches per sweep, keyed by the posting's sequence number", async () => {
  const client = new FixtureClient(PH.responses);
  const found = [...(await phenom(client, PH.board, { sweep: 0 })), ...(await phenom(client, PH.board, { sweep: 1 }))];
  assertEquals(client.requests.length, 2 * PHENOM_MAX_REQUESTS);
  assert(found.length > 0);
  assertEquals(new Set(found.map((p) => p.job_url)).size > 0, true);
  for (const p of found) {
    assertEquals(p.source, "phenom");
    assert(p.job_url.startsWith("https://jobs.bell.ca/ca/en/job/"), p.job_url);
    assertEquals(canonicalKey(p.job_url), `phenom:jobs.bell.ca:${p.job_url.split("/")[6].toUpperCase()}`);
    assert(p.posted_at, "no posted date");
  }
  // Within one half of the rotation a posting appears once.
  const half = await phenom(new FixtureClient(PH.responses), PH.board, { sweep: 1 });
  assertEquals(new Set(half.map((p) => p.job_url)).size, half.length);
});

Deno.test("Bell: the new-grad program is kept as a Canadian new-grad role", async () => {
  const found = await phenom(new FixtureClient(PH.responses), PH.board, { sweep: 0 });
  const records = found.map((p) => toRecord(p, PH.today)).filter((r) => r !== null);
  assert(records.length >= 1, "the pipeline kept nothing");
  assert(records.some((r) => r.title.includes("Graduate Program")));
  assert(records.every((r) => r.description_md === null || r.description_md.length > 0));
});
