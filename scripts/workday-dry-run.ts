// Poll every Workday tenant once and report what the pipeline would keep. Writes nothing.
//
//   deno run --allow-net --allow-read scripts/workday-dry-run.ts [--sweep N] [--all-queries] [--tenant "RBC"]
//
// A normal sweep is two requests per tenant (WORKDAY_MAX_REQUESTS); --all-queries asks for every
// search term, to compare terms. Requests go through the ingest's polite client, so the whole
// run is paced at one request per 2 s across all Workday hosts.

import {
  detailApiUrl, isTrackedRole, loadWorkdayTenants, parseLocations, PoliteClient, toRecord, todayUtc, workday,
  WORKDAY_MAX_REQUESTS, WORKDAY_QUERIES,
} from "../supabase/functions/_shared/ingest/mod.ts";

const args = Deno.args;
const flag = (name: string) => args.includes(name);
const value = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const yaml = await Deno.readTextFile(new URL("../ingest/workday_tenants.yaml", import.meta.url));
let boards = loadWorkdayTenants(yaml);
const only = value("--tenant");
if (only) boards = boards.filter((b) => b.company.toLowerCase().includes(only.toLowerCase()));
const sweep = Number(value("--sweep") ?? 0);
const maxRequests = flag("--all-queries") ? WORKDAY_QUERIES.length : WORKDAY_MAX_REQUESTS;

const client = new PoliteClient();
const today = todayUtc();
const pad = (s: string | number, n: number) => String(s).padEnd(n);
console.log(`${boards.length} tenants, sweep ${sweep}, ${maxRequests} request(s) each\n`);
console.log(`${pad("tenant", 34)}${pad("site", 32)}${pad("returned", 9)}${pad("tracked", 8)}${pad("kept", 6)}${pad("N-loc", 6)}${pad("secs", 6)}error`);

const t0 = performance.now();
const total = { returned: 0, tracked: 0, kept: 0, nLoc: 0, errors: 0, requests: 0 };
const failed: string[] = [];
for (const b of boards) {
  const start = performance.now();
  let returned = 0, tracked = 0, kept = 0, nLoc = 0, error = "";
  try {
    const found = await workday(client, b, { sweep, maxRequests, today });
    returned = found.length;
    for (const p of found) {
      if (!isTrackedRole(p.title)) continue;
      tracked++;
      // "3 Locations" can't be placed from the search result alone; the detail response names them.
      if (/^\d+ locations?$/i.test(p.locations[0] ?? "")) nLoc++;
      else if (parseLocations(p.locations, p.country_hint).length && toRecord(structuredClone(p), today)) {
        kept++;
        if (!detailApiUrl(p.job_url)) error = "no detail url";
      }
    }
  } catch (e) {
    error = String(e instanceof Error ? e.message : e).slice(0, 80);
    failed.push(`${b.company}: ${error}`);
    total.errors++;
  }
  const secs = ((performance.now() - start) / 1000).toFixed(1);
  console.log(`${pad(b.company, 34)}${pad(b.site ?? "", 32)}${pad(returned, 9)}${pad(tracked, 8)}${pad(kept, 6)}${pad(nLoc, 6)}${pad(secs, 6)}${error}`);
  total.returned += returned;
  total.tracked += tracked;
  total.kept += kept;
  total.nLoc += nLoc;
}
const elapsed = (performance.now() - t0) / 1000;
console.log(`\nTotals: ${boards.length} tenants, ${total.returned} postings returned, ${total.tracked} with a student/new-grad title,`);
console.log(`${total.kept} kept by the pipeline (Canadian, upcoming term), ${total.nLoc} tracked titles with an unresolved "N Locations", ${total.errors} tenant errors`);
console.log(`Sweep time: ${elapsed.toFixed(0)} s (${(elapsed / 60).toFixed(1)} min), ${(elapsed / Math.max(boards.length, 1)).toFixed(1)} s per tenant`);
if (failed.length) console.log(`Errors:\n  ${failed.join("\n  ")}`);
