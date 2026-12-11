// Which company job boards to scan.
//
// Two inputs, merged every run:
//   * boards.yaml: curated and YC-discovered boards
//   * boards mined from the apply links in this run's GitHub lists, so any company that
//     posts one internship to a list gets its whole board scanned for more.
//
// The YAML files are passed in as text: an Edge Function has no repo checkout to read from.

import { parse as parseYaml } from "jsr:@std/yaml@1.0.5";
import { type Board, board, type RawPosting } from "./models.ts";
import { parseQsl, urlsplit } from "./normalize.ts";
import { pyre } from "./pyre.ts";

// Separate boards for interns or one country list few roles even at big companies.
const SUB_BOARD = pyre("(universit|intern|campus|student|early|grad|canada|careers?$|jobs$)", "i");

// Path segments that are part of the ATS's own routes, never a company slug.
const RESERVED = new Set(["embed", "job_app", "api", "jobs", "v1", "o", "j", "careers", "en", "en-us"]);
const SLUG = /^[A-Za-z0-9._-]+$/;

export function boardFromUrl(url: string, company: string): Board | null {
  const parts = urlsplit(url);
  const host = parts.netloc.toLowerCase().replace(/^www\./, "");
  const segs = parts.path.split("/").filter((s) => s);
  let slug: string | null = null;
  let ats: string | null = null;

  if (["boards.greenhouse.io", "job-boards.greenhouse.io", "boards.eu.greenhouse.io"].includes(host)) {
    ats = "greenhouse";
    const forParam = parseQsl(parts.query).find(([k, v]) => k === "for" && v !== "")?.[1];
    slug = forParam || (segs.length ? segs[0] : null);
  } else if (host === "jobs.lever.co") {
    [ats, slug] = ["lever", segs[0] ?? null];
  } else if (host === "jobs.ashbyhq.com") {
    [ats, slug] = ["ashby", segs[0] ?? null];
  } else if (host === "apply.workable.com") {
    [ats, slug] = ["workable", segs[0] ?? null];
  } else if (host === "jobs.smartrecruiters.com" || host === "careers.smartrecruiters.com") {
    [ats, slug] = ["smartrecruiters", segs[0] ?? null];
  } else if (host.endsWith(".recruitee.com") && host.split(".").length - 1 === 2) {
    [ats, slug] = ["recruitee", host.split(".")[0]];
  }

  if (!ats || !slug || RESERVED.has(slug.toLowerCase()) || !SLUG.test(slug)) return null;
  if (["greenhouse", "lever", "ashby", "workable"].includes(ats)) slug = slug.toLowerCase();
  return board({ company, ats, slug });
}

// deno-lint-ignore no-explicit-any
type Yaml = any;

export function loadBoards(yamlText: string | null | undefined): Board[] {
  if (!yamlText) return [];
  const data: Yaml = parseYaml(yamlText) ?? {};
  return (data.boards ?? []).map((b: Yaml) =>
    // A Workday board is named by host, tenant and site; its slug is derived from them.
    board({ size: null, domain: null, ...b, ...(b.ats === "workday" ? { slug: `${b.tenant}/${b.site}` } : {}) })
  );
}

/** First occurrence wins, so curated entries keep their company name and size. */
export function mergeBoards(...groups: Board[][]): Board[] {
  const seen = new Map<string, Board>();
  for (const group of groups) {
    for (const b of group) {
      const key = `${b.ats}\u0000${b.slug.toLowerCase()}`;
      if (!seen.has(key)) seen.set(key, b);
    }
  }
  return [...seen.values()];
}

const COMPANY_KEY = pyre(String.raw`\b(inc|ltd|llc|corp|corporation|co|group|sa)\b|[^a-z0-9]`, "g");
export const companyKey = (name: string): string => name.toLowerCase().replace(COMPANY_KEY, "");

export interface BoardConfig {
  boardsYaml?: string | null;
  seedsYaml?: string | null;
}

/** Company size by normalized name, from seeds.yaml and boards.yaml. */
export function knownSizes(cfg: BoardConfig): Map<string, string> {
  const seeds: Yaml = (cfg.seedsYaml ? parseYaml(cfg.seedsYaml) : {}) ?? {};
  const sizes = new Map<string, string>();
  for (const c of seeds.companies ?? []) if (c.size) sizes.set(companyKey(c.name), c.size);
  for (const b of loadBoards(cfg.boardsYaml)) if (b.size) sizes.set(companyKey(b.company), b.size);
  for (const n of seeds.large_companies ?? []) sizes.set(companyKey(n), "large");
  return sizes;
}

/**
 * Employer domain (for logos) by normalized name, from seeds.yaml and boards.yaml. Boards found
 * through the lists carry no domain, so this fills it for companies we know under any board.
 */
export function knownDomains(cfg: BoardConfig): Map<string, string> {
  const seeds: Yaml = (cfg.seedsYaml ? parseYaml(cfg.seedsYaml) : {}) ?? {};
  const domains = new Map<string, string>();
  for (const c of seeds.companies ?? []) if (c.domain) domains.set(companyKey(c.name), c.domain);
  for (const b of loadBoards(cfg.boardsYaml)) if (b.domain) domains.set(companyKey(b.company), b.domain);
  for (const [n, d] of Object.entries(seeds.company_domains ?? {})) domains.set(companyKey(n), d as string);
  return domains;
}

/**
 * Rough size from how many roles a company's full ATS board lists, used only for the
 * feed's combined "startups & mid-size" filter. null when the board isn't the whole
 * company (intern-only boards, or SmartRecruiters, which we query for Canada only).
 */
export function sizeFromOpenings(b: Board, count: number): string | null {
  if (b.ats === "smartrecruiters" || b.ats === "workday" || SUB_BOARD.test(b.slug)) return null;
  return count <= 30 ? "startup" : count <= 300 ? "mid" : "large";
}

export function boardsFromPostings(postings: RawPosting[]): Board[] {
  const found: Board[] = [];
  for (const p of postings) {
    const b = boardFromUrl(p.job_url, p.company_name);
    if (b) found.push(b);
  }
  return mergeBoards(found);
}
