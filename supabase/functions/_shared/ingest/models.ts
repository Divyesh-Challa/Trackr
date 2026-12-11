import type { PyDateTime } from "./pydt.ts";

// Higher wins when the same posting comes from several sources: a company's own ATS
// feed has the real description and is the ground truth for whether it's still open.
export const SOURCE_PRIORITY: Record<string, number> = {
  greenhouse: 3,
  lever: 3,
  ashby: 3,
  workable: 3,
  smartrecruiters: 3,
  recruitee: 3,
  workday: 3,
  successfactors: 3,
  phenom: 3,
  simplify: 2,
  "canadian-tech-internships": 1,
  "canadian-internship-list": 1,
};

export const ATS_SOURCES: Set<string> = new Set(
  Object.entries(SOURCE_PRIORITY).filter(([, v]) => v === 3).map(([k]) => k),
);

export interface Salary {
  min: number | null;
  max: number | null;
  currency: string;
  period: string; // hour | month | year
}

/** A posting as a source reports it, before filtering and normalization. */
export interface RawPosting {
  source: string;
  source_id: string | null;
  company_name: string;
  title: string;
  job_url: string;
  locations: string[];
  description_html: string | null;
  posted_at: PyDateTime | null;
  company_domain: string | null;
  company_size: string | null;
  /** Country the source states (ISO-2), used to resolve bare "Remote" locations. */
  country_hint: string | null;
  workplace_hint: string | null; // remote | hybrid | onsite
  term_hints: string[]; // e.g. ["Summer 2027"]
  category_hint: string | null;
  salary: Salary | null;
  active: boolean;
  /** Set when the board that produced this posting should be fetched for details later. */
  detail_ref: string | null;
}

export function rawPosting(
  p: Pick<RawPosting, "source" | "source_id" | "company_name" | "title" | "job_url" | "locations"> &
    Partial<RawPosting>,
): RawPosting {
  return {
    description_html: null, posted_at: null, company_domain: null, company_size: null, country_hint: null,
    workplace_hint: null, term_hints: [], category_hint: null, salary: null, active: true, detail_ref: null,
    ...p,
  };
}

export interface Board {
  company: string;
  ats: string; // greenhouse | lever | ashby | workable | smartrecruiters | recruitee
  slug: string;
  size: string | null; // startup | mid | large
  domain: string | null;
  /** Workday only: the career site's host, tenant and site name (the slug is `tenant/site`). */
  host?: string;
  tenant?: string;
  site?: string;
  /** Workday and other registry boards: how often to poll (hot | warm | cold). */
  tier?: string;
  /** Phenom only: the `lang` its search widget takes for this site, e.g. en_ca. */
  lang?: string;
}

export function board(b: Pick<Board, "company" | "ats" | "slug"> & Partial<Board>): Board {
  return { size: null, domain: null, ...b };
}

/** A normalized `jobs` row as the SQL `ingest_upsert_jobs` function takes it. */
// deno-lint-ignore no-explicit-any
export type JobRecord = Record<string, any>;
