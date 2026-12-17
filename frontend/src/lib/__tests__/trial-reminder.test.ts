import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { formatTrialEndDate, planPriceLabel, renderTrialEndingEmail } from "../trial-reminder";

describe("trial-reminder", () => {
  it("formats Stripe price amounts and billing intervals", () => {
    expect(planPriceLabel(799, "cad", "month", 1)).toBe("$7.99 CAD / month");
    expect(planPriceLabel(2900, "cad", "month", 4)).toBe("$29 CAD / 4 months");
    expect(planPriceLabel(8000, "cad", "year", 1)).toBe("$80 CAD / year");
    expect(planPriceLabel(1250, "cad", "month", 1)).toBe("$12.50 CAD / month");
    expect(planPriceLabel(null)).toBe("Trackr Pro");
  });

  it("formats trial_end with time in the user's timezone and falls back to Toronto", () => {
    // 2026-12-18 02:30 UTC is the evening of December 17 in Canadian timezones.
    const lateEveningUtc = Date.UTC(2026, 11, 18, 2, 30, 0) / 1000;
    expect(formatTrialEndDate(lateEveningUtc, "America/Regina")).toMatch(/December 17, 2026.+8:30 PM CST/);
    expect(formatTrialEndDate(lateEveningUtc, null)).toMatch(/December 17, 2026.+9:30 PM EST/);
    expect(formatTrialEndDate(lateEveningUtc, "Not/A_Zone")).toMatch(/December 17, 2026.+9:30 PM EST/);
  });

  it("renders a plain reminder with local end date, time, plan price, and /pricing link", () => {
    const lateEveningUtc = Date.UTC(2026, 11, 18, 2, 30, 0) / 1000;
    const out = renderTrialEndingEmail({
      trialEnd: lateEveningUtc,
      timeZone: "America/Regina",
      planLabel: "$29 CAD / 4 months",
      pricingUrl: "https://trackr.example/pricing",
    });

    expect(out.subject).toBe("Your Trackr Pro trial ends on December 17, 2026");
    expect(out.text).toMatch(/7-day Trackr Pro free trial ends on December 17, 2026.+8:30 PM CST/);
    expect(out.text).toContain("$29 CAD / 4 months");
    expect(out.text).toContain("https://trackr.example/pricing");
    expect(out.text.match(/https:\/\/trackr\.example\/pricing/g)).toHaveLength(1);
  });
});
