// Community-maintained internship lists on GitHub.
//
// Postings are facts (company, title, link); we store them with the list credited as the
// source and always link out to the employer's original posting.

import type { HttpClient } from "../http.ts";
import { type RawPosting, rawPosting } from "../models.ts";
import { fromTimestamp, type PyDateTime } from "../pydt.ts";
import { pyre, pyStrip, stripChars } from "../pyre.ts";

export interface ListSource {
  name: string; // value stored in jobs.source
  repo: string; // owner/name, for attribution
  url: string;
  format: "simplify-json" | "markdown-table";
}

export const LISTS: ListSource[] = [
  // Covers Summer plus off-season (Fall / Winter / Spring) terms in its `terms` field.
  {
    name: "simplify",
    repo: "SimplifyJobs/Summer2027-Internships",
    url: "https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json",
    format: "simplify-json",
  },
  {
    name: "canadian-tech-internships",
    repo: "negarprh/Canadian-Tech-Internships-2027",
    url: "https://raw.githubusercontent.com/negarprh/Canadian-Tech-Internships-2027/main/README.md",
    format: "markdown-table",
  },
  {
    name: "canadian-internship-list",
    repo: "Bobwillrule/Canadian-Internship-List",
    url: "https://raw.githubusercontent.com/Bobwillrule/Canadian-Internship-List/main/README.md",
    format: "markdown-table",
  },
];

// deno-lint-ignore no-explicit-any
type Json = any;

export function parseSimplify(items: Json[]): RawPosting[] {
  const out: RawPosting[] = [];
  for (const x of items) {
    if (!(x.is_visible ?? true)) continue;
    const posted = x.date_posted;
    out.push(rawPosting({
      source: "simplify",
      source_id: x.id ?? null,
      company_name: pyStrip(x.company_name || ""),
      title: pyStrip(x.title || ""),
      job_url: x.url || "",
      locations: x.locations || [],
      posted_at: posted ? fromTimestamp(posted) : null,
      term_hints: (x.terms || []).filter((t: string) => t !== "N/A"),
      category_hint: x.category ?? null,
      active: Boolean(x.active),
    }));
  }
  return out;
}

const LINK = pyre(String.raw`\]\((https?://[^)\s]+)\)`, "g");
const CLOSED = pyre("closed|🔒", "i");
const MD_STRIP = pyre("\\*\\*|__|`|<[^>]+>", "g");
const INNER_LINK = pyre(String.raw`\[([^\]]*)\]\([^)]*\)`, "g");
// str.splitlines() boundaries.
const LINE_BREAK = new RegExp("\\r\\n|[\\n\\r\\v\\f\\x1c-\\x1e\\x85\\u2028\\u2029]", "u");
const BR = pyre(String.raw`</?br\s*/?>`, "gi");

function cellText(cell: string): string {
  return pyStrip(cell.replace(INNER_LINK, "$1").replace(MD_STRIP, ""));
}

const MONTHS_SHORT = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTHS_LONG = [
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november",
  "december",
];

/** The formats list tables use: "Oct 26, 2026", "October 26, 2026", "2026-10-26", "Oct 26 2026". */
function parseDate(text: string): PyDateTime | null {
  const t = pyStrip(text);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else {
    m = /^([A-Za-z]+) (\d{1,2}),? (\d{4})$/.exec(t);
    if (!m) return null;
    const name = m[1].toLowerCase();
    const comma = t.includes(",");
    const short = MONTHS_SHORT.indexOf(name);
    const long = MONTHS_LONG.indexOf(name);
    // Python tries "%b %d, %Y", "%B %d, %Y", then "%b %d %Y"; "%B %d %Y" isn't a format, but
    // "%b" also accepts full month names only where they equal the abbreviation (May).
    if (comma) mo = (short >= 0 ? short : long) + 1;
    else mo = short + 1;
    if (mo < 1) return null;
    [d, y] = [Number(m[2]), Number(m[3])];
  }
  if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
  return { y, mo, d, h: 0, mi: 0, s: 0, us: 0, off: 0 };
}

/** Rows of `| Company | Role | Location | Apply | Date |` tables. "↳" repeats the company. */
export function parseMarkdownTable(md: string, source: string): RawPosting[] {
  const out: RawPosting[] = [];
  let company = "";
  let header: string[] | null = null;
  for (const raw of md.split(LINE_BREAK)) {
    const line = pyStrip(raw);
    if (!line.startsWith("|")) {
      header = null;
      continue;
    }
    const cells = stripChars(line, "|").split("|").map(pyStrip);
    const lowered = cells.map((c) => c.toLowerCase());
    if (lowered.includes("company") && lowered.some((c) => c.includes("role") || c.includes("position"))) {
      header = lowered;
      continue;
    }
    if (header === null || [...line].every((c) => "|-: ".includes(c))) continue;
    const row = new Map<string, string>();
    header.forEach((h, i) => {
      if (i < cells.length) row.set(h, cells[i]);
    });
    const find = (pred: (k: string) => boolean): string => {
      for (const [k, v] of row) if (pred(k)) return v;
      return "";
    };
    const name = cellText(row.get("company") ?? "");
    if (name && name !== "↳") company = name;
    const applyCell = find((k) => k.includes("apply") || k.includes("link"));
    const links = [...applyCell.matchAll(LINK)].map((m) => m[1]);
    const closed = CLOSED.test(applyCell);
    // Badge links look like [![Apply](badge.svg)](https://employer/job); the last URL is the job.
    const url = links.length ? links[links.length - 1] : "";
    if (!company || !url) continue;
    const role = cellText(find((k) => k.includes("role") || k.includes("position")));
    const dateCell = find((k) => k.includes("date") || k.includes("posted"));
    out.push(rawPosting({
      source,
      source_id: null,
      company_name: company,
      title: role,
      job_url: url,
      locations: [cellText((row.get("location") ?? "").replace(BR, "; "))],
      posted_at: parseDate(cellText(dateCell)),
      active: !closed,
    }));
  }
  return out;
}

export async function fetchList(client: HttpClient, src: ListSource): Promise<RawPosting[]> {
  if (src.format === "simplify-json") return parseSimplify(await client.getJson(src.url));
  return parseMarkdownTable(await client.getText(src.url), src.name);
}
