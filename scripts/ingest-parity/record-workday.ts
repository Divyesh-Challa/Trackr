// Record Workday CXS responses (search lists and a few posting details) as fixtures.
//
//   deno run --allow-net --allow-read --allow-write scripts/ingest-parity/record-workday.ts
//
// One file per tenant in fixtures/workday/: { board, recorded_at, responses }. A POST is keyed by
// `postKey(url, body)`, a GET by `fixtureKey(url)`. The Python ingest has no Workday source, so
// these live outside fixtures/ats/ and only the Deno tests read them.

import {
  type GetOptions, type HttpClient, detailApiUrl, loadWorkdayTenants, PoliteClient, type PostOptions, toRecord, todayUtc,
  workday, WORKDAY_QUERIES,
} from "../../supabase/functions/_shared/ingest/mod.ts";
import { fixtureKey, postKey } from "./fixture-key.ts";

const OUT = new URL("./fixtures/workday/", import.meta.url);
// Three tenants with different shapes: a bank with several student sites, a campus site, a Waterloo tech firm.
const PICK = ["RBC (Early Talent)", "CIBC (Campus)", "SOTI (Next Gen)"];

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
  async postJson(url: string, body: unknown, opts?: PostOptions) {
    const res = await this.inner.postJson(url, body, opts);
    this.responses[postKey(url, body)] = res;
    return res;
  }
  getText(): Promise<string> {
    return Promise.reject(new Error("unused"));
  }
  resolve(url: string) {
    return Promise.resolve(url);
  }
}

if (import.meta.main) {
  const client = new PoliteClient();
  const yaml = await Deno.readTextFile(new URL("../../ingest/workday_tenants.yaml", import.meta.url));
  const boards = loadWorkdayTenants(yaml).filter((b) => PICK.includes(b.company));
  const today = todayUtc();
  await Deno.mkdir(OUT, { recursive: true });
  for (const b of boards) {
    const rec = new Recorder(client);
    // Every query is recorded (two sweeps of two), so tests can run either half of the rotation.
    const found = [
      ...(await workday(rec, b, { sweep: 0, today })),
      ...(await workday(rec, b, { sweep: 1, today })),
    ];
    const kept = found.filter((p) => toRecord(structuredClone(p), today)).slice(0, 4);
    for (const p of kept) {
      const api = detailApiUrl(p.job_url);
      if (api) await rec.getJson(api, { attempts: 1 }).catch((e) => console.log(`  detail ${api}: ${e}`));
    }
    const name = `${b.tenant}__${b.site}.json`;
    await Deno.writeTextFile(
      new URL(name, OUT),
      JSON.stringify({ board: b, today, queries: WORKDAY_QUERIES, recorded_at: new Date().toISOString(), responses: rec.responses }),
    );
    console.log(`saved ${name}: ${found.length} postings, ${kept.length} kept, ${Object.keys(rec.responses).length} responses`);
  }
}
