export const SURVEY_DAY = 7;

export const DISAPPOINTMENT = [
  { value: "very", label: "Very disappointed" },
  { value: "somewhat", label: "Somewhat disappointed" },
  { value: "not", label: "Not disappointed" },
] as const;
export type Disappointment = (typeof DISAPPOINTMENT)[number]["value"];

const DAY_MS = 86_400_000;

/** The survey is offered from the seventh day after sign-up, once, unless answered or dismissed. */
export function surveyDue(signedUpAt: string | undefined, now: number, answered: boolean, dismissed: boolean): boolean {
  if (answered || dismissed || !signedUpAt) return false;
  const t = Date.parse(signedUpAt);
  return !Number.isNaN(t) && now - t >= SURVEY_DAY * DAY_MS;
}
