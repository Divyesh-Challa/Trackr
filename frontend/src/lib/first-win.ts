import { DISCIPLINES, PROVINCES, feedSearchParams, parseFeedParams, termLabel, type FeedFilters } from "./feed";

/** Variant name recorded on onboarding events for the resume-first setup that every new student sees. */
export const ONBOARDING_VARIANT = "resume_first";

export const SETUP_STEPS = ["Resume", "How you heard about Trackr", "Check what we read", "What you want", "Where you can work", "Matches", "Tailor", "Trial card"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

/** Tailor needs a read resume and AI on; without either the step is left out rather than shown empty. */
export function setupSteps(canTailor: boolean): SetupStep[] {
  return SETUP_STEPS.filter((s) => canTailor || s !== "Tailor");
}

/** How a student's work-permit answer maps to the feed's eligible-only filter: permit holders are hidden from citizen-only roles by default. */
export const WORK_BASES = ["Citizen", "Permanent resident", "Study permit", "Work permit (PGWP, open)", "Other"] as const;
export type WorkBasis = (typeof WORK_BASES)[number];
export const hidesCitizenOnlyByDefault = (basis: string): boolean => basis === "Study permit" || basis === "Work permit (PGWP, open)";

/** Changes some filters of the saved feed defaults and keeps every other one (Where you can work must not drop the provinces What you want saved). */
export function mergeFeedDefaults(current: string | null, patch: Partial<Pick<FeedFilters, "provinces" | "disciplines" | "terms" | "eligibleOnly">>): string | null {
  const filters = parseFeedParams(Object.fromEntries(new URLSearchParams(current ?? "")));
  return feedSearchParams({ ...filters, ...patch }).toString() || null;
}

type Picks = Pick<FeedFilters, "terms" | "disciplines" | "provinces" | "eligibleOnly">;

/** The setup answers that chose the Matches roles, in the words the earlier steps showed, so Matches can say what it did with them. */
export function picksShown(f: Picks): string[] {
  const label = (list: readonly { code: string; label: string }[], code: string) => list.find((o) => o.code === code)?.label ?? code;
  return [
    ...f.terms.map(termLabel),
    ...f.disciplines.map((d) => label(DISCIPLINES, d)),
    ...f.provinces.map((p) => label(PROVINCES, p)),
    ...(f.eligibleOnly ? ["Roles you're eligible for"] : []),
  ];
}

/** The live line under What you want and Where you can work: how many open roles the answers so far leave. */
export function matchCountLine(count: number, picked: boolean): string {
  const n = count.toLocaleString("en-CA");
  if (!picked) return `${n} open ${count === 1 ? "role" : "roles"} right now. Each pick narrows them.`;
  if (count === 0) return "No open roles match all of these yet. Your top matches will come from the whole feed.";
  return `${n} open ${count === 1 ? "role matches" : "roles match"} your picks.`;
}

/**
 * The co-op term a graduation date falls in, as the profile stores it (W2027 = Winter 2027).
 * Resumes print dates like "May 2027" or "Expected Apr. 2027". Only a whole month name or abbreviation right before the year counts, so "Marketing 2027" or "Junior 2027" read as nothing; a bare year gives nothing to choose from.
 */
export function gradTermFromDate(text: string): string | null {
  const found = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?,?\s+(20\d{2})\b/i.exec(text);
  if (!found) return null;
  const m = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(found[1].slice(0, 3).toLowerCase());
  return `${m < 4 ? "W" : m < 8 ? "S" : "F"}${found[2]}`;
}

export const TRIAL_PRICE_LINE = "$29 for a 4-month co-op term.";
export const TRIAL_VALUE_LINE = "An average Waterloo co-op term paid $17,500 in 2025/26.";
export const WATERLOO_EARNINGS_URL = "https://uwaterloo.ca/performance-indicators/co-operative-education-0/average-earnings";

// Values match the check constraint on signup_sources.heard_from.
export const HEARD_FROM_OPTIONS = [
  { v: "friend", label: "A friend" },
  { v: "school", label: "School or club" },
  { v: "linkedin", label: "LinkedIn" },
  { v: "social", label: "TikTok or Instagram" },
  { v: "community", label: "Reddit or Discord" },
  { v: "search", label: "Search" },
  { v: "other", label: "Somewhere else" },
] as const;
