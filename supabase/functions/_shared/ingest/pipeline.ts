// Turn raw postings from every source into deduplicated `jobs` rows.

import {
  disciplines, extractTerms, isTrackedRole, jobType, requirements, termSortKey, upcomingTerms,
} from "./classify.ts";
import { type Location, parseLocations, workModel } from "./locations.ts";
import { ATS_SOURCES, type JobRecord, type RawPosting, SOURCE_PRIORITY } from "./models.ts";
import {
  canonicalKey, cleanUrl, domainFromUrl, fillCompanyDomains, htmlToMarkdown, parseStatedPay, unescapeHtml,
} from "./normalize.ts";
import { dateOfDateTime, isoformat, type PyDate, todayUtc } from "./pydt.ts";
import { pySplit, pyStrip } from "./pyre.ts";

// Postings without a stated term are dropped once they're this old.
export const MAX_AGE_DAYS = 120;

export interface Normalized {
  records: JobRecord[];
  closed_keys: Set<string>;
  kept_by_source: Record<string, number>;
}

function formatLocation(loc: Location): string {
  const place = [loc.city, loc.province].filter((x) => x).join(", ") || "Canada";
  if (loc.remote && !loc.city) return "Remote (Canada)";
  return loc.remote ? `${place} (Remote)` : place;
}

const unique = <T>(xs: T[]): T[] => [...new Set(xs)];

/** The `jobs` row for a posting, or null if it isn't an open Canadian student or new-grad role. */
export function toRecord(p: RawPosting, today: PyDate): JobRecord | null {
  p.title = pyStrip(unescapeHtml(p.title));
  p.company_name = pyStrip(unescapeHtml(p.company_name));
  if (!p.title || !p.job_url || !isTrackedRole(p.title)) return null;
  const locs = parseLocations(p.locations, p.country_hint);
  if (!locs.length) return null;

  const description = htmlToMarkdown(p.description_html);
  // Terms named in the title or by the list are authoritative; if they've all started,
  // the posting is stale. Description mentions are only used to fill gaps, since they
  // can be unrelated ("founded in summer 2019").
  const stated = extractTerms(p.title, ...p.term_hints);
  let terms: string[];
  if (stated.length) {
    terms = upcomingTerms(stated, today);
    if (!terms.length) return null;
  } else {
    terms = upcomingTerms(extractTerms((description ?? "").slice(0, 4000)), today);
    if (!terms.length && p.posted_at && dateOfDateTime(p.posted_at) < today - MAX_AGE_DAYS) return null;
  }

  const salary = p.salary ?? parseStatedPay(description);
  const named = locs.filter((l) => l.city || l.province);
  const primary = named.length ? named[0] : locs[0];
  return {
    source: p.source,
    source_id: p.source_id,
    company_name: pyStrip(p.company_name),
    company_domain: p.company_domain || domainFromUrl(p.job_url),
    company_size: p.company_size,
    title: pySplit(p.title).join(" "), // boards often double-space titles
    locations: unique(locs.map(formatLocation)),
    city: primary.city,
    province: primary.province,
    work_model: workModel(locs, p.workplace_hint),
    job_type: jobType(p.title, description ?? ""),
    term: terms.length ? terms[0] : null,
    terms,
    disciplines: disciplines(p.title, p.category_hint),
    job_url: cleanUrl(p.job_url),
    job_url_canonical: canonicalKey(p.job_url),
    description_md: description,
    salary_min: salary ? salary.min : null,
    salary_max: salary ? salary.max : null,
    salary_currency: salary ? salary.currency : "CAD",
    salary_period: salary ? salary.period : null,
    salary_source: salary ? "posted" : null,
    posted_at: p.posted_at ? isoformat(p.posted_at) : null,
    deadline_at: null,
    ...requirements(description ?? ""),
  };
}

type Rank = [number, number, string];
function rank(r: JobRecord): Rank {
  return [SOURCE_PRIORITY[r.source] ?? 0, r.description_md !== null ? 1 : 0, r.posted_at || ""];
}
function compareRank(a: Rank, b: Rank): number {
  return a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0);
}

const compareTerms = (a: string, b: string): number => {
  const [ay, as] = termSortKey(a);
  const [by, bs] = termSortKey(b);
  return ay - by || as - bs;
};

/** Combine one posting's records from several sources; the best source wins ties. */
export function merge(records: JobRecord[]): JobRecord {
  records = [...records].sort((a, b) => compareRank(rank(b), rank(a)));
  const best: JobRecord = { ...records[0] };
  const terms = unique(records.flatMap((r) => r.terms as string[])).sort(compareTerms);
  best.terms = terms;
  best.term = terms.length ? terms[0] : null;
  for (const key of ["description_md", "company_size", "company_domain", "work_model"]) {
    best[key] = best[key] || records.find((r) => r[key])?.[key] || null;
  }
  Object.assign(best, requirements(best.description_md ?? "")); // the description may come from another source
  if (!best.salary_source) {
    const paid = records.find((r) => r.salary_source === "posted");
    if (paid) {
      for (const key of ["salary_min", "salary_max", "salary_currency", "salary_period", "salary_source"]) {
        best[key] = paid[key];
      }
    }
  }
  const dates = records.filter((r) => r.posted_at).map((r) => r.posted_at as string);
  best.posted_at = dates.length ? dates.reduce((a, b) => (b < a ? b : a)) : null;
  const ds = unique(records.flatMap((r) => (r.disciplines as string[]).filter((d) => d !== "other")));
  best.disciplines = ds.length ? ds : ["other"];
  best.list_seen = records.some((r) => !ATS_SOURCES.has(r.source));
  return best;
}

/** One role at one place, whatever requisition id it was posted under. */
type Identity = { company_name: string; title: string; city: string | null; province: string | null };

export function listingIdentity(
  r: Identity | JobRecord,
): [string, string, string | null, string | null] {
  const title = r.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return [r.company_name.toLowerCase(), title, r.city, r.province];
}

const identityKey = (id: unknown[]): string => JSON.stringify(id);
const listingKey = (r: JobRecord): string => identityKey([...listingIdentity(r), r.terms]);
export const listingIdentityKey = (r: Identity | JobRecord): string => identityKey(listingIdentity(r));

/**
 * Companies often post one role under several requisition ids (same title, city and
 * term). Show it once, keeping the best-sourced record.
 */
export function collapseReposts(records: JobRecord[]): JobRecord[] {
  const best = new Map<string, JobRecord>();
  for (const r of records) {
    const key = listingKey(r);
    const cur = best.get(key);
    if (!cur || compareRank(rank(r), rank(cur)) > 0) best.set(key, r);
  }
  return [...best.values()];
}

export function normalize(postings: RawPosting[], today: PyDate = todayUtc()): Normalized {
  const { records, closed } = toRecords(postings, today);
  return normalizeRecords(records, closed);
}

/** The records toRecord keeps from the open postings, and the canonical keys of the closed ones. */
export function toRecords(postings: RawPosting[], today: PyDate): { records: JobRecord[]; closed: Set<string> } {
  const records: JobRecord[] = [];
  const closed = new Set<string>();
  for (const p of postings) {
    if (!p.active) {
      if (p.job_url) closed.add(canonicalKey(p.job_url));
      continue;
    }
    const record = toRecord(p, today);
    if (record) records.push(record);
  }
  return { records, closed };
}

/**
 * Merge records of one posting, collapse reposts and share company domains. Records interact only
 * through their URL and company name, so records split into groups by company (the full pass's steps)
 * merge as they would together, provided each group keeps its records in their original order.
 */
export function normalizeRecords(records: JobRecord[], closed: Set<string> = new Set()): Normalized {
  const groups = new Map<string, JobRecord[]>();
  for (const record of records) {
    const g = groups.get(record.job_url_canonical);
    if (g) g.push(record);
    else groups.set(record.job_url_canonical, [record]);
  }

  const merged = collapseReposts([...groups.values()].map(merge));
  fillCompanyDomains(merged);
  const kept: Record<string, number> = {};
  for (const r of merged) kept[r.source] = (kept[r.source] ?? 0) + 1;
  // A list may still mark a posting closed after its ATS reopened it; the live feed wins.
  return { records: merged, closed_keys: new Set([...closed].filter((k) => !groups.has(k))), kept_by_source: kept };
}
