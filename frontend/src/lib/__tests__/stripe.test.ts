import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { PLANS, parsePlan } from "../stripe";
import { planPriceLabel } from "../trial-reminder";
import { PRICES } from "../../../scripts/stripe-setup.mjs";

describe("PLANS and parsePlan", () => {
  it("matches each PLANS entry label to planPriceLabel() of its Stripe PRICES entry", () => {
    for (const plan of Object.values(PLANS)) {
      const price = PRICES.find((p: { lookup_key: string }) => p.lookup_key === plan.lookupKey);
      expect(price).toBeDefined();
      expect(plan.label).toBe(
        planPriceLabel(price!.unit_amount, "cad", price!.recurring.interval, price!.recurring.interval_count),
      );
    }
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
