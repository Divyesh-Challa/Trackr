// Weekly social cards: counts and layout data for scripts/render-social-cards.mts.
// Imports stay relative with .ts extensions so node can run this file directly, like resume.ts.
import { CITIES } from "./collections.ts";

export type CardJob = {
  company_name: string;
  company_domain: string | null;
  city: string | null;
  disciplines: string[];
  job_type: string | null;
  title: string;
  /** coalesce(posted_at, first_seen_at), as the Discover feed sorts and filters on it. */
  posted_sort: string | null;
  is_repost: boolean;
};

export type CardRow = { label: string; value: string; domain?: string | null };
export type Card = {
  id: "overall" | "cities" | "disciplines" | "companies" | "24h";
  eyebrow: string;
  /** The one big number, or null when the rows are the content. */
  big: string | null;
  headline: string;
  rows: CardRow[];
  /** Site path, with its own query when it opens a filtered feed, before the UTM tags. */
  path: string;
};

// Mirrors DISCIPLINES in feed.ts, which node cannot import directly; a unit test keeps them in step.
export const DISCIPLINE_LABELS: Record<string, string> = {
  software: "Software",
  data_ml: "Data & ML",
  hardware: "Hardware",
  product_design: "Product & Design",
  security_it: "IT & Security",
  quant: "Quant",
  business: "Business",
  mechanical: "Other engineering",
};

const DAY_MS = 86_400_000;
const STUDENT_TYPES = new Set(["coop", "internship"]);

/** Co-op and internship roles first seen in the last `days` days, reposts left out. */
export function recentStudentRoles(jobs: CardJob[], now: Date, days: number): CardJob[] {
  const since = now.getTime() - days * DAY_MS;
  return jobs.filter((j) => {
    if (j.is_repost || !j.job_type || !STUDENT_TYPES.has(j.job_type) || !j.posted_sort) return false;
    const t = Date.parse(j.posted_sort);
    return t >= since && t <= now.getTime();
  });
}

function tally<T>(items: T[], keys: (item: T) => string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of items) for (const k of new Set(keys(item))) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export const fmt = (n: number) => n.toLocaleString("en-CA");

export function buildCards(jobs: CardJob[], now: Date): Card[] {
  const week = recentStudentRoles(jobs, now, 7);
  const day = recentStudentRoles(jobs, now, 1);

  // A collection's `city` param lists every suburb that counts toward it.
  const metros = CITIES.flatMap((c) => (c.params.city ? [{ name: c.name, cities: new Set(c.params.city.split(",")) }] : []));
  const cityRows = tally(week, (j) => metros.filter((m) => j.city && m.cities.has(j.city)).map((m) => m.name))
    .slice(0, 6)
    .map(([label, n]) => ({ label, value: fmt(n) }));

  const disciplineRows = tally(week, (j) => j.disciplines.filter((d) => d in DISCIPLINE_LABELS))
    .slice(0, 6)
    .map(([code, n]) => ({ label: DISCIPLINE_LABELS[code], value: fmt(n) }));

  const domains = new Map<string, string | null>();
  for (const j of week) if (!domains.get(j.company_name)) domains.set(j.company_name, j.company_domain);
  const companyRows = tally(week, (j) => [j.company_name])
    .slice(0, 8)
    .map(([label, n]) => ({ label, value: `${fmt(n)} new`, domain: domains.get(label) ?? null }));

  const newest = [...day].sort((a, b) => Date.parse(b.posted_sort!) - Date.parse(a.posted_sort!));
  const dayRows = newest.slice(0, 6).map((j) => ({ label: j.title, value: j.company_name, domain: j.company_domain }));

  return [
    { id: "overall", eyebrow: "This week", big: fmt(week.length), headline: "new co-op and intern roles in Canada", rows: [], path: "/discover?type=coop,internship&posted=7&sort=recent" },
    { id: "cities", eyebrow: "This week", big: null, headline: "New co-op and intern roles by city", rows: cityRows, path: "/internships" },
    { id: "disciplines", eyebrow: "This week", big: null, headline: "New co-op and intern roles by discipline", rows: disciplineRows, path: "/roles" },
    { id: "companies", eyebrow: "Hiring now", big: null, headline: "Companies with the most new co-op and intern roles this week", rows: companyRows, path: "/companies" },
    { id: "24h", eyebrow: "Last 24 hours", big: fmt(day.length), headline: "co-op and intern roles posted since yesterday", rows: dayRows, path: "/discover?type=coop,internship&posted=3&sort=recent" },
  ];
}

/** Week label for the utm_campaign tag: the local date the cards were made, e.g. 2026-12-17. */
export function campaignDate(now: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** The tagged link for a card; signup_sources records source, medium and campaign from it. */
export function cardLink(siteUrl: string, card: Pick<Card, "id" | "path">, now: Date, source = "cards"): string {
  const utm = new URLSearchParams({ utm_source: source, utm_medium: "social", utm_campaign: `${campaignDate(now)}-${card.id}` });
  // Appended by hand so the commas in a feed filter stay readable on a card that prints the link.
  return `${siteUrl}${card.path}${card.path.includes("?") ? "&" : "?"}${utm}`;
}

/** What the card prints: the link without its scheme. */
export const displayLink = (link: string) => link.replace(/^https?:\/\//, "");
