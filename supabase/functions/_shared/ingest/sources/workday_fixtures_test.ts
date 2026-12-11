// Workday against responses recorded from three live tenants (scripts/ingest-parity/record-workday.ts).

import { assert, assertEquals } from "jsr:@std/assert@1";
import { detailApiUrl, enrich } from "../enrich.ts";
import { type GetOptions, type HttpClient, NotFound } from "../http.ts";
import type { Board } from "../models.ts";
import { canonicalKey } from "../normalize.ts";
import { toRecord } from "../pipeline.ts";
import { workday, WORKDAY_MAX_REQUESTS } from "./workday.ts";

const DIR = new URL("../../../../../scripts/ingest-parity/fixtures/workday/", import.meta.url);

// deno-lint-ignore no-explicit-any
type Json = any;
interface Fixture {
  board: Board;
  today: number;
  responses: Record<string, Json>;
}

const fixtures: [string, Fixture][] = [];
for (const entry of [...Deno.readDirSync(DIR)].filter((e) => e.name.endsWith(".json")).sort((a, b) => a.name.localeCompare(b.name))) {
  fixtures.push([entry.name, JSON.parse(Deno.readTextFileSync(new URL(entry.name, DIR)))]);
}

class FixtureClient implements HttpClient {
  posts: string[] = [];
  constructor(private responses: Record<string, Json>) {}
  postJson(url: string, body: unknown) {
    const key = `POST ${url} ${JSON.stringify(body)}`;
    this.posts.push(key);
    if (!(key in this.responses)) throw new NotFound(key);
    return Promise.resolve(this.responses[key]);
  }
  getJson(url: string, _opts?: GetOptions) {
    if (!(url in this.responses)) return Promise.reject(new NotFound(url));
    return Promise.resolve(this.responses[url]);
  }
  getText = () => Promise.reject(new Error("unused"));
  resolve = (u: string) => Promise.resolve(u);
}

Deno.test("fixtures cover three tenants", () => {
  assertEquals(fixtures.length, 3);
});

for (const [name, fx] of fixtures) {
  Deno.test(`${name}: both halves of the search rotation parse into postings with stable keys`, async () => {
    const client = new FixtureClient(fx.responses);
    const found = [
      ...(await workday(client, fx.board, { sweep: 0, today: fx.today })),
      ...(await workday(client, fx.board, { sweep: 1, today: fx.today })),
    ];
    assertEquals(client.posts.length, 2 * WORKDAY_MAX_REQUESTS);
    assert(found.length > 0);
    const host = fx.board.host!;
    for (const p of found) {
      assert(p.title && p.job_url && p.source_id, `incomplete posting ${JSON.stringify(p)}`);
      assert(p.job_url.startsWith(`https://${host}/${fx.board.site}/job/`), p.job_url);
      assertEquals(p.source, "workday");
      assertEquals(p.company_name, fx.board.company);
      // The key is the posting's requisition id under the host's first label, as normalize derives it.
      const key = canonicalKey(p.job_url);
      assert(key.startsWith(`workday:${fx.board.tenant}:`), `${key} for ${p.job_url}`);
      assertEquals(key, `workday:${host.split(".")[0]}:${p.job_url.split("_").pop()!.toLowerCase()}`);
      assert(detailApiUrl(p.job_url)?.startsWith(`https://${host}/wday/cxs/${fx.board.tenant}/${fx.board.site}/job/`), p.job_url);
    }
    // Within one rotation half, a posting appears once.
    const half = await workday(client, fx.board, { sweep: 0, today: fx.today });
    assertEquals(new Set(half.map((p) => p.job_url)).size, half.length);
  });

  Deno.test(`${name}: kept postings are student roles and their recorded details fill in`, async () => {
    const client = new FixtureClient(fx.responses);
    const found = [
      ...(await workday(client, fx.board, { sweep: 0, today: fx.today })),
      ...(await workday(client, fx.board, { sweep: 1, today: fx.today })),
    ];
    const records = found.map((p) => toRecord(p, fx.today)).filter((r) => r !== null);
    assert(records.length > 0, "the pipeline kept nothing");
    for (const r of records) assertEquals(r.source, "workday");
    const stats = await enrich(client, records, new Set(), { budgetS: 5 });
    assert((stats.filled ?? 0) > 0, `no detail filled: ${JSON.stringify(stats)}`);
    // Postings the recorder did not fetch a detail for come back as not_found, never as a crash.
    assertEquals((stats.failed ?? 0) + (stats.deferred ?? 0), 0);
    for (const r of records.filter((r) => r.description_md)) assert(r.description_md.length > 50);
  });
}
