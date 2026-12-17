import { describe, expect, it } from "vitest";
import { FIRST_WIN_STEPS, firstWinSteps, topMatches } from "../first-win";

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
