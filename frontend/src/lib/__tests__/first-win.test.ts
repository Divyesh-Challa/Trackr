import { describe, expect, it } from "vitest";
import { FIRST_WIN_STEPS, firstWinSteps, topMatches } from "../first-win";
import { bucketFor, decide } from "../flags";

// Intent: the first-run steps are Resume, Matches, Tailor, Alerts, Trial card, and Tailor is skipped
// when AI is off or the resume is not read.
describe("first-win step order", () => {
  it("runs Resume, Matches, Tailor, Alerts, Trial card when tailoring is possible", () => {
    expect(firstWinSteps(true)).toEqual(["Resume", "Matches", "Tailor", "Alerts", "Trial card"]);
    expect(FIRST_WIN_STEPS).toEqual(["Resume", "Matches", "Tailor", "Alerts", "Trial card"]);
  });
  it("skips only Tailor when AI is off or the resume was not read", () => {
    expect(firstWinSteps(false)).toEqual(["Resume", "Matches", "Alerts", "Trial card"]);
  });
});

describe("top matches", () => {
  const job = (id: string, match_percent: number | null) => ({ id, match_percent });
  it("takes the three highest match_percent roles, best first", () => {
    const jobs = [job("a", 40), job("b", 92), job("c", 71), job("d", 88), job("e", null)];
    expect(topMatches(jobs).map((j) => j.id)).toEqual(["b", "d", "c"]);
  });
  it("keeps feed order when no role has a score", () => {
    const jobs = [job("a", null), job("b", null), job("c", null), job("d", null)];
    expect(topMatches(jobs).map((j) => j.id)).toEqual(["a", "b", "c"]);
  });
  it("puts scored roles ahead of unscored ones", () => {
    expect(topMatches([job("a", null), job("b", 10)], 2).map((j) => j.id)).toEqual(["b", "a"]);
  });
});

// Intent: the flag is seeded at rollout_percent 50, so about half of students are flagged and the same student stays in one variant.
describe("onboarding_first_win at 50%", () => {
  const flag = { enabled: true, rollout_percent: 50 };
  const ids = Array.from({ length: 2000 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
  it("flags roughly half of users", () => {
    const on = ids.filter((id) => decide(flag, null, "onboarding_first_win", id)).length;
    expect(on).toBeGreaterThan(900);
    expect(on).toBeLessThan(1100);
  });
  it("is stable per user", () => {
    expect(bucketFor("onboarding_first_win", ids[7])).toBe(bucketFor("onboarding_first_win", ids[7]));
  });
});
