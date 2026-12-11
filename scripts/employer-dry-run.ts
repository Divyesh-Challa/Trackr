// Poll every employer in ingest/employer_sources.yaml once and report what the pipeline would keep.
// Writes nothing.
//
//   deno run --allow-net --allow-read scripts/employer-dry-run.ts [--sweep N] [--employer "Bell"]
//
// A sweep is what the ingest sends: one GET per SuccessFactors feed, two searches per Phenom site,
// two for a Workday tenant, one Workable board. Requests go through the ingest's polite client, so
// each host is paced (see HOST_PACING).

import { parse as parseYaml } from "jsr:@std/yaml@1.0.5";
import {
  detailApiUrl, employerBoard, FETCHERS, isTrackedRole, parseLocations, PoliteClient, SUPPORTED_SYSTEMS, toRecord, todayUtc,
  workday, workdayBoard, type Board,
} from "../supabase/functions/_shared/ingest/mod.ts";

const args = Deno.args;
const value = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const sweep = Number(value("--sweep") ?? 0);
const only = value("--employer");

// deno-lint-ignore no-explicit-any
type Entry = any;
const data = parseYaml(await Deno.readTextFile(new URL("../ingest/employer_sources.yaml", import.meta.url))) as { employers: Entry[] };
const boards: Board[] = data.employers
  .filter((e) => !only || e.name.toLowerCase().includes(only.toLowerCase()))
  .map((e) => {
    if (e.system === "workday") return workdayBoard(e);
    if (e.system === "workable") return { company: e.name, ats: "workable", slug: e.slug, size: null, domain: e.domain ?? null };
    if ((SUPPORTED_SYSTEMS as readonly string[]).includes(e.system)) return employerBoard(e);
    throw new Error(`no adapter for ${e.system}`);
  });

const client = new PoliteClient();
const today = todayUtc();
const pad = (s: string | number, n: number) => String(s).padEnd(n);
console.log(`${boards.length} employers, sweep ${sweep}\n`);
console.log(`${pad("employer", 30)}${pad("system", 16)}${pad("postings", 9)}${pad("student", 8)}${pad("kept", 6)}${pad("secs", 6)}error`);

const t0 = performance.now();
const total = { postings: 0, student: 0, kept: 0, errors: 0 };
for (const b of boards) {
  const start = performance.now();
  let postings = 0, student = 0, kept = 0, error = "";
  try {
    const found = b.ats === "workday" ? await workday(client, b, { sweep, today }) : await FETCHERS[b.ats](client, b);
    postings = found.length;
    for (const p of found) {
      if (!isTrackedRole(p.title)) continue;
      student++;
      if (/^\d+ locations?$/i.test(p.locations[0] ?? "")) continue; // Workday "N Locations": needs the detail
      if (parseLocations(p.locations, p.country_hint).length && toRecord(structuredClone(p), today)) {
        kept++;
        if (b.ats === "workday" && !detailApiUrl(p.job_url)) error = "no detail url";
      }
    }
  } catch (e) {
    error = String(e instanceof Error ? e.message : e).slice(0, 80);
    total.errors++;
  }
  const secs = ((performance.now() - start) / 1000).toFixed(1);
  console.log(`${pad(b.company, 30)}${pad(b.ats, 16)}${pad(postings, 9)}${pad(student, 8)}${pad(kept, 6)}${pad(secs, 6)}${error}`);
  total.postings += postings;
  total.student += student;
  total.kept += kept;
}
const elapsed = (performance.now() - t0) / 1000;
console.log(`\nTotals: ${boards.length} employers, ${total.postings} postings returned, ${total.student} with a student/new-grad title,`);
console.log(`${total.kept} kept by the pipeline (Canadian, upcoming term), ${total.errors} errors`);
console.log(`Sweep time: ${elapsed.toFixed(0)} s (${(elapsed / 60).toFixed(1)} min)`);
