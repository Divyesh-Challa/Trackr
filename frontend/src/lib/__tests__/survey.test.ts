import { describe, expect, it } from "vitest";
import { surveyDue } from "../survey";

// Intent: "a once-per-account, dismissible Home prompt on day 7 after sign-up".
const signup = "2026-12-01T12:00:00.000Z";
const at = (iso: string) => Date.parse(iso);

describe("surveyDue", () => {
  it("waits until seven full days after sign-up", () => {
    expect(surveyDue(signup, at("2026-12-08T11:59:59.000Z"), false, false)).toBe(false);
    expect(surveyDue(signup, at("2026-12-08T12:00:00.000Z"), false, false)).toBe(true);
  });
  it("stays due on later days until handled", () => {
    expect(surveyDue(signup, at("2026-12-20T00:00:00.000Z"), false, false)).toBe(true);
  });
  it("never returns after an answer or a dismissal", () => {
    const later = at("2026-12-20T00:00:00.000Z");
    expect(surveyDue(signup, later, true, false)).toBe(false);
    expect(surveyDue(signup, later, false, true)).toBe(false);
  });
  it("is off without a usable sign-up date", () => {
    expect(surveyDue(undefined, at("2026-12-20T00:00:00.000Z"), false, false)).toBe(false);
    expect(surveyDue("nonsense", at("2026-12-20T00:00:00.000Z"), false, false)).toBe(false);
  });
});
