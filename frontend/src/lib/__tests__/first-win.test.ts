import { describe, expect, it } from "vitest";
import { FIRST_WIN_STEPS, firstWinSteps } from "../first-win";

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
