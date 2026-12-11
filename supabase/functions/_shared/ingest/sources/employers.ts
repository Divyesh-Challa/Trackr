// Employer career sites that publish a public listing without a login: SAP SuccessFactors
// (the XML job feed at /sitemap.xml) and Phenom (the JSON search the site's own page calls).
// The registry of verified employers is ingest/employer_sources.yaml.
//
//   * successfactors: one GET returns every posting the employer has open (up to 30 MB at
//     Scotiabank), so a sweep is one request. Only student and new-grad titles are kept.
//   * phenom: `POST https://{host}/widgets` with the search the page sends. Results are fuzzy
//     (semantic), so a sweep asks for a few student terms and the shared classifier decides.

import { parse as parseYaml } from "jsr:@std/yaml@1.0.5";
import { isTrackedRole } from "../classify.ts";
import type { HttpClient } from "../http.ts";
import { type Board, board, type RawPosting, rawPosting } from "../models.ts";
import { fromIsoformat } from "../pydt.ts";

// deno-lint-ignore no-explicit-any
type Json = any;

export const SUPPORTED_SYSTEMS = ["successfactors", "phenom"] as const;
/** Student and new-grad search terms for Phenom (its search is semantic, so plain "intern" is fine). */
export const PHENOM_QUERIES = ["internship", "co-op", "student", "new graduate"];
/** Requests one Phenom site gets per sweep. */
export const PHENOM_MAX_REQUESTS = 2;
export const PHENOM_PAGE_SIZE = 20;
/** The feeds are large; the client's usual 25 s is not enough for Scotiabank's. */
export const FEED_TIMEOUT_MS = 90_000;

export interface EmployerEntry {
  name: string;
  domain?: string | null;
  system: string;
  host: string;
  /** Phenom: the `lang` of the site's search widget. */
  lang?: string;
  tier?: string;
}

/** The board for a registry entry. Its slug is the host. */
export function employerBoard(e: EmployerEntry): Board {
  return board({
    company: e.name, ats: e.system, slug: e.host, domain: e.domain ?? null, host: e.host, lang: e.lang, tier: e.tier,
  });
}

/** Read `ingest/employer_sources.yaml`; entries of a system without an adapter here are skipped. */
export function loadEmployerSources(yamlText: string): Board[] {
  const data: Json = parseYaml(yamlText) ?? {};
  return (data.employers ?? [])
    .filter((e: EmployerEntry) => (SUPPORTED_SYSTEMS as readonly string[]).includes(e.system))
    .map(employerBoard);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Decode XML/HTML character references, once. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref[0] === "#") {
      const code = ref[1].toLowerCase() === "x" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    }
    return ENTITIES[ref.toLowerCase()] ?? whole;
  });
}

function xmlText(item: string, tag: string): string | null {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(item);
  if (!m) return null;
  const inner = m[1].trim();
  const cdata = /^<!\[CDATA\[([\s\S]*)\]\]>$/.exec(inner);
  return cdata ? cdata[1] : decodeEntities(inner);
}

/**
 * `g:location` reads "City, REGION, CC" with an optional postal code at the end ("Oshawa, ON, CA, L1H 8W8")
 * or "City, CC". The two-letter country code is read here because the shared location parser would take
 * "Lima, LIM, PE" for Prince Edward Island. Returns the location spelled with "Canada", or null for
 * another country; text that does not follow the format is passed through for the parser to judge.
 */
export function sfLocation(raw: string): string | null {
  const parts = raw.split(",").map((p) => p.trim()).filter((p) => p);
  const isCode = (p: string | undefined) => !!p && /^[A-Z]{2}$/.test(p);
  const idx = isCode(parts[parts.length - 1]) ? parts.length - 1 : isCode(parts[parts.length - 2]) ? parts.length - 2 : -1;
  if (idx < 1) return raw;
  return parts[idx] === "CA" ? `${parts.slice(0, idx).join(", ")}, Canada` : null;
}

/**
 * The RSS items of a SuccessFactors feed as postings. The title carries the location in
 * brackets ("Mortgage Specialist (Ajax, ON, CA)"); it is cut when it repeats `g:location`.
 * Only tracked titles are kept, with their description (embedded images removed): the rest
 * are dropped by the pipeline anyway and would hold the whole feed in memory.
 */
export function parseSuccessFactorsFeed(xml: string, b: Board): RawPosting[] {
  const out: RawPosting[] = [];
  const seen = new Set<string>();
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = m[1];
    const location = xmlText(item, "g:location") ?? "";
    const place = sfLocation(location);
    if (place === null) continue; // another country
    let title = xmlText(item, "title") ?? "";
    if (location && title.endsWith(`(${location})`)) title = title.slice(0, -(location.length + 2)).trimEnd();
    const url = xmlText(item, "link");
    if (!title || !url || !isTrackedRole(title) || seen.has(url)) continue;
    seen.add(url);
    const html = xmlText(item, "description");
    out.push(rawPosting({
      source: b.ats,
      source_id: xmlText(item, "g:id"),
      company_name: b.company,
      company_size: b.size,
      company_domain: b.domain,
      title,
      job_url: url,
      locations: [place],
      description_html: html ? decodeEntities(html).replace(/<img\b[^>]*>/gi, "") : null,
    }));
  }
  return out;
}

/** One SuccessFactors career site: a single GET of its job feed. */
export async function successfactors(client: HttpClient, b: Board): Promise<RawPosting[]> {
  if (!b.host) throw new Error(`successfactors board ${b.company} needs a host`);
  return parseSuccessFactorsFeed(await client.getText(`https://${b.host}/sitemap.xml`, { timeoutMs: FEED_TIMEOUT_MS }), b);
}

export interface PhenomOptions {
  queries?: string[];
  maxRequests?: number;
  /** Which slice of `queries` this sweep asks for; consecutive sweeps cover the whole list. */
  sweep?: number;
}

/** The terms one Phenom sweep asks for: `maxRequests` of them, starting where the last sweep stopped. */
export function phenomQueries(opts: PhenomOptions = {}): string[] {
  const queries = [...new Set((opts.queries ?? PHENOM_QUERIES).map((q) => q.trim()).filter((q) => q))];
  const n = Math.min(opts.maxRequests ?? PHENOM_MAX_REQUESTS, queries.length);
  const start = ((opts.sweep ?? 0) * n) % Math.max(queries.length, 1);
  return Array.from({ length: n }, (_, i) => queries[(start + i) % queries.length]);
}

/** The body the career page's own search sends to `/widgets`. */
export function phenomSearchBody(lang: string, keywords: string, size = PHENOM_PAGE_SIZE) {
  return {
    lang, deviceType: "desktop", country: lang.split("_")[1] ?? "ca", pageName: "search-results", ddoKey: "refineSearch",
    sortBy: "", subsearch: "", from: 0, jobs: true, counts: false, all_fields: ["category", "country", "state", "city", "type"],
    size, clearAll: false, jdsource: "facets", isSliderEnable: false, pageId: "page11", siteType: "external", keywords,
    global: true, selected_fields: {}, locationData: {},
  };
}

/** "en_CA" -> "ca/en": the path prefix Phenom puts before /job/. */
export function phenomPathLocale(locale: string | null | undefined): string {
  const [lang, cc] = (locale ?? "en_CA").split("_");
  return `${(cc ?? "CA").toLowerCase()}/${(lang ?? "en").toLowerCase()}`;
}

export function phenomJobUrl(host: string, job: Json): string {
  const slug = String(job.title ?? "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "job";
  return `https://${host}/${phenomPathLocale(job.locale)}/job/${job.jobSeqNo ?? job.jobId}/${slug}`;
}

/** "2026-11-13T00:00:00.000+0000" */
function phenomDate(value: string | null | undefined) {
  return value ? fromIsoformat(value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")) : null;
}

/** One Phenom career site, deduplicated across the sweep's search terms. */
export async function phenom(client: HttpClient, b: Board, opts: PhenomOptions = {}): Promise<RawPosting[]> {
  if (!b.host) throw new Error(`phenom board ${b.company} needs a host`);
  const api = `https://${b.host}/widgets`;
  const seen = new Set<string>();
  const out: RawPosting[] = [];
  for (const query of phenomQueries(opts)) {
    const data: Json = await client.postJson(api, phenomSearchBody(b.lang ?? "en_ca", query));
    for (const j of data?.refineSearch?.data?.jobs ?? []) {
      const id = String(j.jobSeqNo ?? j.jobId ?? "");
      if (!id || !j.title || seen.has(id)) continue;
      seen.add(id);
      const country: string = j.country ?? "";
      const places: string[] = (j.multi_location?.length ? j.multi_location : [j.location ?? ""]).filter((x: string) => x);
      // Bell says "Regina, Saskatchewan"; add the country when the site gives it separately.
      const locations = places.map((p) => (country && !p.toLowerCase().includes(country.toLowerCase()) ? `${p}, ${country}` : p));
      out.push(rawPosting({
        source: b.ats,
        source_id: String(j.reqId ?? j.jobId ?? id),
        company_name: b.company,
        company_size: b.size,
        company_domain: b.domain,
        title: j.title,
        job_url: phenomJobUrl(b.host, j),
        locations: locations.length ? locations : [""],
        description_html: j.description ?? null,
        posted_at: phenomDate(j.postedDate ?? j.dateCreated),
      }));
    }
  }
  return out;
}
