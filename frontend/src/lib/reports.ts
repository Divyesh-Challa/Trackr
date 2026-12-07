import { DISCIPLINES, termLabel } from "./feed";

export type Item = { key: string; count: number };
export type Figures = {
  total: number;
  companies: number;
  with_pay: number;
  median_hourly: number | null;
  hourly_samples: number;
  speed_median_min: number | null;
  speed_samples: number;
  by_discipline: Item[];
  by_city: Item[];
  by_term: Item[];
  by_type: Item[];
  top_companies: Item[];
  by_source: Item[];
};

const TYPES: Record<string, string> = { internship: "Internship", coop: "Co-op", new_grad: "New grad", full_time: "Full-time" };
export const label = {
  discipline: (k: string) => DISCIPLINES.find((d) => d.code === k)?.label ?? k,
  term: termLabel,
  type: (k: string) => TYPES[k] ?? k,
};

/** "2026-11" ⇄ "2026-11-01", and "November 2026". */
export const monthSlug = (month: string) => month.slice(0, 7);
export const monthDate = (slug: string) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(slug) ? `${slug}-01` : null);
export const monthName = (month: string) =>
  new Date(`${month.slice(0, 7)}-15T12:00:00`).toLocaleDateString("en-CA", { month: "long", year: "numeric" });

const pct = (n: number, of: number) => Math.round((100 * n) / of);
const num = (n: number) => n.toLocaleString("en-CA");

/** A few plain sentences written from the figures; anything without enough data is left out. */
export function narrative(f: Figures): string[] {
  if (!f.total) return ["We didn't record any new postings this month."];
  const out = [`We saw ${num(f.total)} new roles from ${num(f.companies)} ${f.companies === 1 ? "company" : "companies"}.`];
  const d = f.by_discipline[0];
  if (d) out.push(`${label.discipline(d.key)} led with ${num(d.count)} roles (${pct(d.count, f.total)}% of the month).`);
  const c = f.by_city[0];
  if (c) out.push(`${c.key} had the most postings of any city, at ${num(c.count)}.`);
  out.push(`${pct(f.with_pay, f.total)}% of postings stated pay.`);
  if (f.median_hourly !== null && f.hourly_samples >= 10)
    out.push(`Among the ${f.hourly_samples} that gave an hourly rate, the median was $${f.median_hourly}/hour.`);
  if (f.speed_median_min !== null && f.speed_samples >= 20)
    out.push(`On company boards we watch, we saw a typical new role ${f.speed_median_min} minutes after it went live.`);
  return out;
}
