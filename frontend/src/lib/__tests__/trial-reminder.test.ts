import { describe, expect, it } from "vitest";
import { formatTrialEndDate, planPriceLabel, renderTrialEndingEmail } from "../trial-reminder";

// Intent: TRL-8 part align-billing-and-trial-email (plain reminder email 3 days before trial charge).
describe("trial-reminder", () => {
  it("maps known lookup keys and falls back cleanly for custom prices", () => {
    expect(planPriceLabel("trackr_pro_monthly")).toBe("$7.99 CAD / month");
    expect(planPriceLabel("trackr_pro_term")).toBe("$29 CAD / 4 months");
    expect(planPriceLabel(null, 1250, "cad", "month", 1)).toBe("$12.50 CAD / month");
    expect(planPriceLabel(null, 2900, "cad", "month", 4)).toBe("$29 CAD / 4 months");
    expect(planPriceLabel(null, null)).toBe("Trackr Pro");
  });

  it("formats Unix trial_end timestamps in UTC", () => {
    expect(formatTrialEndDate(Date.UTC(2026, 11, 17, 15, 0, 0) / 1000)).toBe("December 17, 2026");
  });

  it("renders a plain reminder with end date, plan price, portal link, and /pricing fallback", () => {
    const out = renderTrialEndingEmail({
      trialEnd: Date.UTC(2026, 11, 17, 15, 0, 0) / 1000,
      planLabel: "$29 CAD / 4 months",
      manageUrl: "https://billing.stripe.com/p/session/test_123",
      pricingUrl: "https://trackr.example/pricing",
    });

    expect(out.subject).toBe("Your Trackr Pro trial ends on December 17, 2026");
    expect(out.text).toContain("December 17, 2026");
    expect(out.text).toContain("$29 CAD / 4 months");
    expect(out.text).toContain("https://billing.stripe.com/p/session/test_123");
    expect(out.text).toContain("https://trackr.example/pricing");
  });

  it("does not duplicate the link when manageUrl falls back to pricingUrl", () => {
    const out = renderTrialEndingEmail({
      trialEnd: null,
      planLabel: "$7.99 CAD / month",
      manageUrl: "https://trackr.example/pricing",
      pricingUrl: "https://trackr.example/pricing",
    });

    expect(out.subject).toBe("Your Trackr Pro trial ends in 3 days");
    expect(out.text.match(/https:\/\/trackr\.example\/pricing/g)).toHaveLength(1);
  });
});
