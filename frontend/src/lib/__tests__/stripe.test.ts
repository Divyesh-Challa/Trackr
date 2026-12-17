import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { PLANS, parsePlan } from "../stripe";

describe("PLANS and parsePlan", () => {
  it("defines monthly, term, and $80 CAD year plans", () => {
    expect(PLANS).toEqual({
      monthly: { lookupKey: "trackr_pro_monthly", label: "$7.99 CAD / month" },
      term: { lookupKey: "trackr_pro_term", label: "$29 CAD / 4 months" },
      year: { lookupKey: "trackr_pro_year", label: "$80 CAD / year" },
    });
  });

  it("accepts valid plan keys and falls back to monthly for invalid or prototype values", () => {
    expect(parsePlan("monthly")).toBe("monthly");
    expect(parsePlan("term")).toBe("term");
    expect(parsePlan("year")).toBe("year");
    expect(parsePlan(null)).toBe("monthly");
    expect(parsePlan(undefined)).toBe("monthly");
    expect(parsePlan("")).toBe("monthly");
    expect(parsePlan("yearly")).toBe("monthly");
    expect(parsePlan("toString")).toBe("monthly");
    expect(parsePlan("constructor")).toBe("monthly");
  });
});
