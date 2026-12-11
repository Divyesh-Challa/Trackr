// Public job-board APIs that companies publish through their applicant tracking system.
//
// Each fetcher returns every posting on the board; filtering to Canadian student roles
// happens later in one place (pipeline.ts).

import type { HttpClient } from "../http.ts";
import { type Board, type RawPosting, rawPosting, type Salary } from "../models.ts";
import { fromIsoformat, fromTimestamp, type PyDateTime } from "../pydt.ts";
import { pyRound } from "../pyre.ts";
import { phenom, successfactors } from "./employers.ts";
import { tierQueries, workday } from "./workday.ts";

// deno-lint-ignore no-explicit-any
type Json = any;

/** Python truthiness, for fields the boards leave null, 0, "" or absent. */
const truthy = (v: Json): boolean => !(v === null || v === undefined || v === 0 || v === "" || v === false);
/** Python str() for the scalar ids boards send. */
const pyStr = (v: Json): string => (v === null || v === undefined ? "None" : v === true ? "True" : v === false ? "False" : String(v));

function iso(value: string | null | undefined): PyDateTime | null {
  if (!value) return null;
  if (typeof value !== "string") throw new TypeError("expected an ISO date string");
  return fromIsoformat(value.replace("Z", "+00:00"));
}

function epochMs(value: number | null | undefined): PyDateTime | null {
  return value ? fromTimestamp(value / 1000) : null;
}

const base = (board: Board, kw: Omit<Parameters<typeof rawPosting>[0], "source" | "company_name">): RawPosting =>
  rawPosting({ source: board.ats, company_name: board.company, company_size: board.size, company_domain: board.domain, ...kw });

const filterTruthy = (xs: Json[]): string[] => xs.filter(truthy);

export async function greenhouse(client: HttpClient, board: Board): Promise<RawPosting[]> {
  const data = await client.getJson(`https://boards-api.greenhouse.io/v1/boards/${board.slug}/jobs`, {
    params: { content: "true" },
  });
  const out: RawPosting[] = [];
  for (const j of data.jobs ?? []) {
    const locations: string[] = [(j.location ?? {}).name || ""];
    for (const o of j.offices ?? []) locations.push(o.location || o.name || "");
    let salary: Salary | null = null;
    for (const meta of j.metadata ?? []) {
      const value = meta.value;
      if (meta.value_type === "currency_range" && value !== null && typeof value === "object" && !Array.isArray(value)) {
        let lo: number, hi: number;
        try {
          lo = pyFloat(value.min_value);
          hi = pyFloat(value.max_value);
        } catch {
          continue;
        }
        const period = hi < 300 ? "hour" : "year";
        salary = { min: pyRound(lo), max: pyRound(hi), currency: value.unit || "CAD", period };
        break;
      }
    }
    out.push(base(board, {
      source_id: pyStr(j.id),
      title: j.title ?? "",
      job_url: j.absolute_url ?? "",
      locations,
      description_html: j.content ?? null,
      // Not updated_at: an edit after going live would understate how fast we found it.
      posted_at: iso(j.first_published),
      salary,
    }));
  }
  return out;
}

/** float(x) for the JSON values a currency range holds; throws like Python's KeyError/TypeError/ValueError. */
function pyFloat(v: Json): number {
  if (v === undefined || v === null) throw new TypeError("not a number");
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) return Number(v);
  throw new TypeError("not a number");
}

const LEVER_PERIODS: Record<string, string> = { "per-hour-wage": "hour", "per-month-salary": "month", "per-year-salary": "year" };

export async function lever(client: HttpClient, board: Board): Promise<RawPosting[]> {
  const data = await client.getJson(`https://api.lever.co/v0/postings/${board.slug}`, { params: { mode: "json" } });
  const out: RawPosting[] = [];
  for (const j of data) {
    const cats = j.categories ?? {};
    const parts: string[] = [j.description || ""];
    for (const section of j.lists ?? []) {
      parts.push(`<h3>${section.text ?? ""}</h3><ul>${section.content ?? ""}</ul>`);
    }
    parts.push(j.additional || "");
    let salary: Salary | null = null;
    const sr = j.salaryRange ?? {};
    if (truthy(sr.min) || truthy(sr.max)) {
      salary = {
        min: sr.min ?? null, max: sr.max ?? null, currency: sr.currency || "CAD",
        period: LEVER_PERIODS[sr.interval ?? ""] ?? "year",
      };
    }
    out.push(base(board, {
      source_id: j.id,
      title: j.text ?? "",
      job_url: j.hostedUrl ?? "",
      locations: truthy(cats.allLocations) ? cats.allLocations : [cats.location || ""],
      description_html: parts.join(""),
      posted_at: epochMs(j.createdAt),
      country_hint: j.country ?? null,
      workplace_hint: (j.workplaceType || "").toLowerCase() || null,
      category_hint: cats.team ?? null,
      salary,
    }));
  }
  return out;
}

const ASHBY_PERIODS: Record<string, string> = { HOUR: "hour", MONTH: "month", YEAR: "year" };

function ashbyCountry(address: Json): string | null {
  const country = ((address ?? {}).postalAddress ?? {}).addressCountry || "";
  if (["canada", "ca"].includes(country.toLowerCase())) return "CA";
  return country.slice(0, 2).toUpperCase() || null;
}

export async function ashby(client: HttpClient, board: Board): Promise<RawPosting[]> {
  const data = await client.getJson(`https://api.ashbyhq.com/posting-api/job-board/${board.slug}`, {
    params: { includeCompensation: "true" },
  });
  const out: RawPosting[] = [];
  for (const j of data.jobs ?? []) {
    if (j.isListed === false) continue;
    const locations: string[] = [j.location || ""];
    const countries = new Set<string | null>([ashbyCountry(j.address)]);
    for (const sec of j.secondaryLocations ?? []) {
      locations.push(sec.location || "");
      countries.add(ashbyCountry(sec.address));
    }
    let salary: Salary | null = null;
    for (const comp of (j.compensation ?? {}).summaryComponents ?? []) {
      if (comp.compensationType === "Salary" && (truthy(comp.minValue) || truthy(comp.maxValue))) {
        const parts = (comp.interval || "").split(/[\s_]+/);
        salary = {
          // Python's `x and round(x)`: a missing or zero bound stays as it is.
          min: truthy(comp.minValue) ? pyRound(comp.minValue) : comp.minValue ?? null,
          max: truthy(comp.maxValue) ? pyRound(comp.maxValue) : comp.maxValue ?? null,
          currency: comp.currencyCode || "CAD",
          period: ASHBY_PERIODS[parts[parts.length - 1].toUpperCase()] ?? "year",
        };
        break;
      }
    }
    const workplace = (j.workplaceType || "").toLowerCase();
    out.push(base(board, {
      source_id: j.id,
      title: j.title ?? "",
      job_url: j.jobUrl ?? "",
      locations,
      description_html: j.descriptionHtml ?? null,
      posted_at: iso(j.publishedAt),
      country_hint: countries.has("CA") ? "CA" : null,
      workplace_hint: ({ remote: "remote", hybrid: "hybrid", onsite: "onsite" } as Record<string, string>)[workplace] ?? null,
      category_hint: j.department ?? null,
      salary,
    }));
  }
  return out;
}

export async function workable(client: HttpClient, board: Board): Promise<RawPosting[]> {
  const data = await client.getJson(`https://apply.workable.com/api/v1/widget/accounts/${board.slug}`, {
    params: { details: "true" },
  });
  const out: RawPosting[] = [];
  for (const j of data.jobs ?? []) {
    const locs: Json[] = truthy(j.locations) ? j.locations : [{ city: j.city, region: j.state, countryCode: j.country }];
    const locations = locs.map((l) => filterTruthy([l.city, l.region, l.country || l.countryCode]).join(", "));
    const isCa = locs.some((l) => (l.countryCode || "").toUpperCase() === "CA" || l.country === "Canada");
    out.push(base(board, {
      source_id: j.shortcode ?? null,
      title: j.title ?? "",
      job_url: j.url || j.shortlink || "",
      locations,
      description_html: j.description ?? null,
      posted_at: iso(j.published_on || j.created_at),
      country_hint: isCa ? "CA" : null,
      workplace_hint: j.telecommuting ? "remote" : null,
    }));
  }
  return out;
}

/** Lists Canadian postings only; descriptions are fetched later for the ones we keep. */
export async function smartrecruiters(client: HttpClient, board: Board): Promise<RawPosting[]> {
  const out: RawPosting[] = [];
  let offset = 0;
  while (true) {
    const data = await client.getJson(`https://api.smartrecruiters.com/v1/companies/${board.slug}/postings`, {
      params: { limit: 100, offset, country: "ca" },
    });
    for (const j of data.content ?? []) {
      const loc = j.location ?? {};
      out.push(rawPosting({
        source: board.ats,
        company_name: (j.company ?? {}).name || board.company,
        company_size: board.size,
        company_domain: board.domain,
        source_id: pyStr(j.id),
        title: j.name ?? "",
        job_url: `https://jobs.smartrecruiters.com/${board.slug}/${j.id}`,
        locations: [filterTruthy([loc.city, loc.region, "Canada"]).join(", ")],
        posted_at: iso(j.releasedDate),
        country_hint: "CA",
        workplace_hint: loc.remote ? "remote" : loc.hybrid ? "hybrid" : null,
        detail_ref: j.ref ?? null,
      }));
    }
    offset += 100;
    if (offset >= (data.totalFound ?? 0) || offset >= 1000) return out;
  }
}

export async function smartrecruitersDetail(client: HttpClient, posting: RawPosting): Promise<void> {
  if (!posting.detail_ref) return;
  const data = await client.getJson(posting.detail_ref);
  const sections: Json[] = Object.values(((data.jobAd ?? {}).sections) ?? {});
  posting.description_html = sections.filter((s) => truthy(s.text))
    .map((s) => `<h3>${s.title ?? ""}</h3>${s.text}`).join("");
  posting.job_url = data.postingUrl || posting.job_url;
}

export async function recruitee(client: HttpClient, board: Board): Promise<RawPosting[]> {
  const data = await client.getJson(`https://${board.slug}.recruitee.com/api/offers/`);
  const out: RawPosting[] = [];
  for (const j of data.offers ?? []) {
    out.push(base(board, {
      source_id: pyStr(j.id),
      title: j.title ?? "",
      job_url: j.careers_url ?? "",
      locations: [j.location || filterTruthy([j.city, j.country]).join(", ")],
      description_html: (j.description || "") + (j.requirements || ""),
      posted_at: iso(j.published_at || j.created_at),
      country_hint: (j.country_code || "").toUpperCase() || null,
      workplace_hint: j.remote ? "remote" : j.hybrid ? "hybrid" : null,
    }));
  }
  return out;
}

/** `sweep` numbers consecutive sweeps of one lane, so keyword searches rotate across them. */
export interface FetchContext {
  sweep?: number;
}

export type Fetcher = (client: HttpClient, board: Board, ctx?: FetchContext) => Promise<RawPosting[]>;

// Workday and Phenom rotate their search terms, two per sweep. Without a sweep number the period is
// 5 minutes (the fast lane's); a lane on another period passes its own count, or an hourly lane would
// always land on the same half of the terms.
const sweepOf = (ctx?: FetchContext) => ctx?.sweep ?? Math.floor(Date.now() / 300_000);
const workdaySweep: Fetcher = (client, b, ctx) => workday(client, b, { queries: tierQueries(b.tier, sweepOf(ctx)) });

const phenomSweep: Fetcher = (client, b, ctx) => phenom(client, b, { sweep: sweepOf(ctx) });

export const FETCHERS: Record<string, Fetcher> = {
  greenhouse, lever, ashby, workable, smartrecruiters, recruitee, workday: workdaySweep, successfactors, phenom: phenomSweep,
};
