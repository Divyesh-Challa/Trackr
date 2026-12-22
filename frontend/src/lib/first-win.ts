export const FIRST_WIN_FLAG = "onboarding_first_win";

/** Variant names as recorded on onboarding events. */
export type OnboardingVariant = "first_win" | "control";

export const FIRST_WIN_STEPS = ["Resume", "Matches", "Tailor", "Alerts", "Trial card"] as const;
export type FirstWinStep = (typeof FIRST_WIN_STEPS)[number];

/** Tailor needs a read resume and AI on; without either the step is left out rather than shown empty. */
export function firstWinSteps(canTailor: boolean): FirstWinStep[] {
  return FIRST_WIN_STEPS.filter((s) => canTailor || s !== "Tailor");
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
