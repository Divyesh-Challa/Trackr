// Weekly post drafts: facts from the public feed, the copy guard, and the Buffer request.
// Used by scripts/weekly-buffer-drafts.mts. Imports keep their .ts extension so node can run it directly.
import { CITIES } from "./collections.ts";

export type DraftJob = {
  company_name: string;
  city: string | null;
  disciplines: string[];
  job_type: string | null;
  posted_sort: string | null;
  is_repost: boolean;
  salary_min: number | null;
};

export type WeeklyFacts = {
  openRoles: number;
  companies: number;
  newThisWeek: number;
  cities: { name: string; count: number }[];
  disciplines: { name: string; count: number }[];
  topCompany: { name: string; count: number } | null;
  /** Share of this week's new roles that state pay, whole percent. */
  statedPayPercent: number | null;
};

// Mirrors DISCIPLINE labels in social-cards.ts; the feed stores codes.
const DISCIPLINE_LABELS: Record<string, string> = {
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

function tally(keys: string[][]): [string, number][] {
  const counts = new Map<string, number>();
  for (const ks of keys) for (const k of new Set(ks)) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** `openJobs` is every active role; the week's figures count co-op and intern roles first seen in the last 7 days, reposts left out. */
export function buildFacts(openJobs: DraftJob[], now: Date): WeeklyFacts {
  const since = now.getTime() - 7 * DAY_MS;
  const week = openJobs.filter((j) => {
    if (j.is_repost || !j.job_type || !STUDENT_TYPES.has(j.job_type) || !j.posted_sort) return false;
    const t = Date.parse(j.posted_sort);
    return t >= since && t <= now.getTime();
  });

  // A collection's `city` param lists every suburb that counts toward the metro.
  const metros = CITIES.flatMap((c) => (c.params.city ? [{ name: c.name, cities: new Set(c.params.city.split(",")) }] : []));
  const cities = tally(week.map((j) => metros.filter((m) => j.city && m.cities.has(j.city)).map((m) => m.name)))
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));
  const disciplines = tally(week.map((j) => j.disciplines.filter((d) => d in DISCIPLINE_LABELS)))
    .slice(0, 3)
    .map(([code, count]) => ({ name: DISCIPLINE_LABELS[code], count }));
  const top = tally(week.map((j) => [j.company_name]))[0];

  return {
    openRoles: openJobs.length,
    companies: new Set(openJobs.map((j) => j.company_name)).size,
    newThisWeek: week.length,
    cities,
    disciplines,
    topCompany: top ? { name: top[0], count: top[1] } : null,
    statedPayPercent: week.length ? Math.round((100 * week.filter((j) => j.salary_min !== null).length) / week.length) : null,
  };
}

export const fmt = (n: number) => n.toLocaleString("en-CA");

/** Facts as the plain lines the model may use; it is told to use no other number. */
export function factLines(f: WeeklyFacts): string[] {
  const lines = [
    `${fmt(f.openRoles)} open roles from ${fmt(f.companies)} companies right now`,
    `${fmt(f.newThisWeek)} new co-op and internship roles in the last 7 days`,
  ];
  if (f.cities.length) lines.push(`New roles this week by city: ${f.cities.map((c) => `${c.name} ${fmt(c.count)}`).join(", ")}`);
  if (f.disciplines.length) lines.push(`By discipline: ${f.disciplines.map((d) => `${d.name} ${fmt(d.count)}`).join(", ")}`);
  if (f.topCompany) lines.push(`Most new roles: ${f.topCompany.name} with ${fmt(f.topCompany.count)}`);
  if (f.statedPayPercent !== null) lines.push(`${f.statedPayPercent}% of this week's new roles state pay`);
  return lines;
}

export type Service = "linkedin" | "instagram" | "tiktok" | "youtube";
export const SERVICES: Service[] = ["linkedin", "instagram", "tiktok", "youtube"];

/** Per-network limits from Buffer's character-limit guide; TikTok is the with-video figure. */
export const TEXT_LIMITS: Record<Service, number> = { linkedin: 3000, instagram: 2200, tiktok: 2200, youtube: 5000 };

/** Monday's date in the local zone, e.g. 2026-12-21; the campaign tag groups a week's sign-ups. */
export function weekTag(now: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function weeklyLink(siteUrl: string, service: Service, now: Date): string {
  const utm = new URLSearchParams({ utm_source: service, utm_medium: "social", utm_campaign: `weekly-${weekTag(now)}` });
  return `${siteUrl}/discover?type=coop,internship&posted=7&sort=recent&${utm}`;
}

/** Deterministic copy, used when the model is skipped or fails the guard. */
export function templateDraft(service: Service, f: WeeklyFacts, link: string): string {
  const cityLine = f.cities.length ? ` Most new roles: ${f.cities.slice(0, 3).map((c) => `${c.name} (${fmt(c.count)})`).join(", ")}.` : "";
  const head = `${fmt(f.newThisWeek)} new co-op and internship roles in Canada this week, ${fmt(f.openRoles)} open from ${fmt(f.companies)} companies.${cityLine}`;
  if (service === "linkedin") return `${head}\n\nBuilt a tracker that pulls them in as they post so students stop refreshing career pages.\n\nBrowse them free: ${link}`;
  return `${head}\n\nFree for students: ${link}`;
}

export type Guarded = { ok: true } | { ok: false; reason: string };

/**
 * Copy from a model is only usable when every number in it is one of ours, it carries the
 * tagged link once, stays under the network's limit and does not point people to Reddit.
 */
export function guardDraft(text: string, service: Service, f: WeeklyFacts, link: string): Guarded {
  if (!text.trim()) return { ok: false, reason: "empty" };
  if (text.length > TEXT_LIMITS[service]) return { ok: false, reason: "over the character limit" };
  if (text.split(link).length !== 2) return { ok: false, reason: "tagged link must appear exactly once" };
  if (/reddit/i.test(text)) return { ok: false, reason: "mentions Reddit" };
  const allowed = new Set(factLines(f).flatMap((l) => l.match(/\d[\d,]*/g) ?? []).map((s) => s.replace(/,/g, "")));
  const body = text.replace(link, "");
  for (const m of body.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) {
    if (!allowed.has(m.replace(/,/g, ""))) return { ok: false, reason: `number ${m} is not in the facts` };
  }
  return { ok: true };
}

export function draftPrompt(service: Service, f: WeeklyFacts, link: string): string {
  return [
    `Write one ${service} post for Trackr, a free job tracker and feed for Canadian students hunting co-ops and internships.`,
    "Lead with the most striking fact below. Plain, specific, no hype, no emoji, no hashtags beyond two at the end.",
    service === "linkedin" ? "Under 900 characters." : "Under 400 characters.",
    "Use only these facts and no other number:",
    ...factLines(f).map((l) => `- ${l}`),
    `Include this link exactly once, unchanged: ${link}`,
    "Never mention Reddit. Output only the post text.",
  ].join("\n");
}

export type BufferChannel = { id: string; name: string; service: string };

/** The createPost mutation with saveToDraft true: Buffer keeps it as a draft until someone schedules it there. */
export const CREATE_DRAFT_MUTATION = `mutation CreateDraft($input: CreatePostInput!) {
  createPost(input: $input) {
    ... on PostActionSuccess { post { id } }
    ... on MutationError { message }
  }
}`;

export function draftInput(channelId: string, text: string) {
  return { channelId, text, schedulingType: "automatic", mode: "addToQueue", saveToDraft: true, aiAssisted: true };
}
