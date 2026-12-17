// Workday career sites, through the public JSON search each site's own page calls
// (`POST https://{host}/wday/cxs/{tenant}/{site}/jobs`).
//
// The search is fuzzy and returns at most 20 postings per request, so a sweep asks for a few
// student-role keywords and keeps what the shared classifier (pipeline.ts) accepts. Details are
// not fetched here: the posting URL goes through `detailApiUrl` in enrich.ts like a list
// posting, so only postings that are new to the database cost a second request.

import { parse as parseYaml } from "jsr:@std/yaml@1.0.5";
import { detailApiUrl, parseDetail } from "../enrich.ts";
import { type HttpClient, HttpStatusError, NotFound } from "../http.ts";
import { type Board, board, type RawPosting, rawPosting } from "../models.ts";
import { type PyDate, type PyDateTime, todayUtc } from "../pydt.ts";

// deno-lint-ignore no-explicit-any
type Json = any;

/** Search terms for student and new-grad roles. Plain "intern" also matches "international". */
export const WORKDAY_QUERIES = ["internship", "coop", "student", "new graduate"];
/** Requests one tenant gets per sweep. A sweep rotates through WORKDAY_QUERIES this many at a time. */
export const WORKDAY_MAX_REQUESTS = 2;
export const WORKDAY_PAGE_SIZE = 20;

export interface WorkdayOptions {
  queries?: string[];
  maxRequests?: number;
  /** Which slice of `queries` this sweep asks for; consecutive sweeps cover the whole list. */
  sweep?: number;
  today?: PyDate;
}

/** The Workday board for a tenants-file or boards.yaml entry. Its slug is `tenant/site`. */
export function workdayBoard(
  b: { name?: string; company?: string; domain?: string | null; host: string; tenant: string; site: string; tier?: string },
): Board {
  return board({
    company: (b.company ?? b.name) as string, ats: "workday", slug: `${b.tenant}/${b.site}`,
    domain: b.domain ?? null, host: b.host, tenant: b.tenant, site: b.site, tier: b.tier,
  });
}

/** Read `ingest/workday_tenants.yaml`. */
export function loadWorkdayTenants(yamlText: string): Board[] {
  const data: Json = parseYaml(yamlText) ?? {};
  return (data.tenants ?? []).map(workdayBoard);
}

/** The queries one sweep runs: `maxRequests` of them, starting where the last sweep stopped. */
export function sweepQueries(opts: WorkdayOptions = {}): string[] {
  const queries = [...new Set((opts.queries ?? WORKDAY_QUERIES).map((q) => q.trim()).filter((q) => q))];
  const n = Math.min(opts.maxRequests ?? WORKDAY_MAX_REQUESTS, queries.length);
  const start = ((opts.sweep ?? 0) * n) % Math.max(queries.length, 1);
  return Array.from({ length: n }, (_, i) => queries[(start + i) % queries.length]);
}

/**
 * The searches one tenant runs this sweep. Hot tenants are swept every 5 minutes, so they run one search
 * a sweep to stay inside Workday's rate limit: "internship" every other sweep, the other terms in turn
 * between. Other tiers run sweepQueries' two.
 */
export function tierQueries(tier: string | undefined, sweep: number): string[] {
  if (tier !== "hot") return sweepQueries({ sweep });
  if (sweep % 2 === 0) return [WORKDAY_QUERIES[0]];
  const rest = WORKDAY_QUERIES.slice(1);
  return [rest[Math.floor(sweep / 2) % rest.length]];
}

/** "Posted Today", "Posted 3 Days Ago": a date only (midnight UTC), null for "30+ Days Ago" or anything else. */
export function parsePostedOn(text: string | null | undefined, today: PyDate = todayUtc()): PyDateTime | null {
  const t = (text ?? "").trim().toLowerCase();
  let days: number;
  if (t === "posted today") days = 0;
  else if (t === "posted yesterday") days = 1;
  else {
    const m = /^posted (\d+) days? ago$/.exec(t);
    if (!m) return null;
    days = Number(m[1]);
  }
  const d = new Date((today - days) * 86_400_000);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: 0, mi: 0, s: 0, us: 0, off: 0 };
}

/** The public page for a posting. `normalize.canonicalKey` turns it into `workday:{host label}:{requisition}`. */
export function workdayJobUrl(host: string, site: string, externalPath: string, tenant?: string): string {
  // Workday's other host (Magna) puts the page under /recruiting/{tenant}/{site}.
  if (host.endsWith(".myworkdaysite.com") && tenant) {
    return `https://${host}/en-US/recruiting/${tenant}/${site}${externalPath.startsWith("/") ? "" : "/"}${externalPath}`;
  }
  return `https://${host}/${site}${externalPath.startsWith("/") ? "" : "/"}${externalPath}`;
}

/** Detail fetches per sweep for multi-site postings (see placeFromDetail). */
export const WORKDAY_PLACE_MAX = 20;
const N_LOCATIONS = /^\d+ locations?$/i;

/** A search result for a multi-site posting says only "7 Locations"; its detail names the places. */
export function needsPlaces(p: RawPosting): boolean {
  return p.source === "workday" && p.locations.length === 1 && N_LOCATIONS.test(p.locations[0].trim());
}

/** The places a Workday detail response names: its primary location, then any additional ones. */
export function placesFromDetail(data: Json): string[] {
  const info = data?.jobPostingInfo ?? {};
  const places = [info.location, ...(Array.isArray(info.additionalLocations) ? info.additionalLocations : [])];
  return [...new Set(places.filter((x): x is string => typeof x === "string" && x.trim() !== ""))];
}

/** Fill a multi-site posting's places, description and date from its detail. */
export async function placeFromDetail(client: HttpClient, p: RawPosting): Promise<void> {
  const api = detailApiUrl(p.job_url);
  if (!api) return;
  const data = await client.getJson(api, { attempts: 1 });
  const places = placesFromDetail(data);
  if (places.length) p.locations = places;
  const [html, posted] = parseDetail(data);
  p.description_html = p.description_html ?? html;
  p.posted_at = p.posted_at ?? posted;
}

/**
 * Whether a detail request's error means the posting is gone. Workday answers 404 for a requisition it
 * does not know and 403 "permission denied", as its own JSON error, for a posting it took down. Its
 * Cloudflare front also answers 403 when it blocks a caller, but as an HTML page, so that is no answer.
 */
export function postingGone(err: unknown): boolean {
  if (err instanceof NotFound) return true;
  if (!(err instanceof HttpStatusError) || err.status !== 403) return false;
  try {
    return JSON.parse(err.body)?.httpStatus === 403;
  } catch {
    return false;
  }
}

/**
 * Is a Workday posting's page still there: true when its detail answers, false when Workday says it is
 * gone, null with no answer (rate limit, timeout, an unexpected body), undefined for a URL with no detail.
 */
export async function pageFound(client: HttpClient, jobUrl: string): Promise<boolean | null | undefined> {
  const api = detailApiUrl(jobUrl);
  if (!api) return undefined;
  try {
    // One try: a 429 backoff would hold Workday's one request slot past the lane's budget.
    const data = await client.getJson(api, { attempts: 1 });
    return data?.jobPostingInfo ? true : null;
  } catch (err) {
    return postingGone(err) ? false : null;
  }
}

/** Fetch one tenant's student-role search results, deduplicated across the sweep's queries. */
export async function workday(
  client: HttpClient,
  b: Board,
  opts: WorkdayOptions = {},
): Promise<RawPosting[]> {
  if (!b.host || !b.tenant || !b.site) throw new Error(`workday board ${b.company} needs host, tenant and site`);
  const today = opts.today ?? todayUtc();
  const api = `https://${b.host}/wday/cxs/${b.tenant}/${b.site}/jobs`;
  const seen = new Set<string>();
  const out: RawPosting[] = [];
  for (const query of sweepQueries(opts)) {
    const data: Json = await client.postJson(api, {
      limit: WORKDAY_PAGE_SIZE, offset: 0, searchText: query, appliedFacets: {},
    });
    for (const j of data.jobPostings ?? []) {
      const path: string = j.externalPath ?? "";
      if (!path || seen.has(path)) continue;
      seen.add(path);
      const bullets: string[] = (j.bulletFields ?? []).filter((x: unknown) => typeof x === "string" && x);
      out.push(rawPosting({
        source: b.ats,
        source_id: bullets[0] ?? null,
        company_name: b.company,
        company_size: b.size,
        company_domain: b.domain,
        title: j.title ?? "",
        job_url: workdayJobUrl(b.host, b.site, path, b.tenant),
        locations: [j.locationsText ?? ""],
        posted_at: parsePostedOn(j.postedOn, today),
      }));
    }
  }
  return out;
}
