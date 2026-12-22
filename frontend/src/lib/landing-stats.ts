import { ATS_SOURCES, seenAfterMinutes } from "./speed";
import type { CardJob } from "./social-cards";

/** The columns the landing page reads for every open role. */
export type LandingJob = {
  source: string;
  title: string;
  company_name: string;
  company_domain: string | null;
  city: string | null;
  job_type: string | null;
  disciplines: string[];
  terms: string[];
  posted_at: string | null;
  first_seen_at: string;
  list_seen_at: string | null;
  is_repost: boolean;
};

/** A role with any of these tags is a CS role; the outside-CS number counts the rest, "other"-only included. */
export const CS_DISCIPLINES = ["software", "data_ml", "security_it"] as const;

/** Below these a number is left out rather than shown small. */
export const OPEN_FLOOR = 100;
export const PROOF_FLOOR = 20;

export const isBoardRole = (j: Pick<LandingJob, "source">) => ATS_SOURCES.has(j.source);

export const isOutsideCs = (j: Pick<LandingJob, "disciplines">) => !j.disciplines.some((d) => (CS_DISCIPLINES as readonly string[]).includes(d));

export type LandingCounts = {
  /** Board roles no community list has carried (list_seen_at is null). */
  boardOnly: number;
  outsideCs: number;
  termCounts: { term: string; n: number }[];
};

export function landingCounts(jobs: LandingJob[]): LandingCounts {
  const terms = new Map<string, number>();
  for (const j of jobs) for (const t of new Set(j.terms)) terms.set(t, (terms.get(t) ?? 0) + 1);
  return {
    boardOnly: jobs.filter((j) => isBoardRole(j) && j.list_seen_at === null).length,
    outsideCs: jobs.filter(isOutsideCs).length,
    termCounts: [...terms].map(([term, n]) => ({ term, n })).sort((a, b) => b.n - a.n || a.term.localeCompare(b.term)),
  };
}

/** A number to show, or null when it is under its floor. */
export const aboveFloor = (n: number, floor: number): number | null => (n >= floor ? n : null);

export type PanelRow = { title: string; company: string; domain: string | null; city: string | null; term: string | null; minutes: number };

/** Longest gap the panel shows; a longer one reads as slow, not as proof. */
export const PANEL_MAX_MIN = 60;

/** The newest board roles with an honest posting-to-seen gap of 0 to 60 minutes. */
export function panelRows(jobs: LandingJob[], limit = 4): PanelRow[] {
  return jobs
    .filter((j) => isBoardRole(j) && !j.is_repost)
    .sort((a, b) => Date.parse(b.first_seen_at) - Date.parse(a.first_seen_at))
    .flatMap((j) => {
      const minutes = seenAfterMinutes(j.source, j.posted_at, j.first_seen_at);
      if (minutes === null || minutes > PANEL_MAX_MIN) return [];
      return [{ title: j.title, company: j.company_name, domain: j.company_domain, city: j.city, term: j.terms[0] ?? null, minutes }];
    })
    .slice(0, limit);
}

/** Rows in the shape buildCards() reads. */
export const toCardJobs = (jobs: LandingJob[]): CardJob[] =>
  jobs.map((j) => ({
    company_name: j.company_name,
    company_domain: j.company_domain,
    city: j.city,
    disciplines: j.disciplines,
    job_type: j.job_type,
    title: j.title,
    posted_sort: j.posted_at ?? j.first_seen_at,
    is_repost: j.is_repost,
  }));
