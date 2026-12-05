import { describe, expect, it } from "vitest";
import { feedSearchParams, minPayFilter, parseFeedParams } from "../feed";

describe("pay and eligibility filters", () => {
  it("converts the hourly floor for yearly and monthly ranges", () => {
    expect(minPayFilter(25)).toBe(
      "and(salary_period.eq.hour,salary_min.gte.25),and(salary_period.eq.year,salary_min.gte.52000),and(salary_period.eq.month,salary_min.gte.4325)"
    );
  });
  it("round-trips through the URL and rejects unknown amounts", () => {
    const f = parseFeedParams({ pay: "30", eligible: "1" });
    expect([f.minPay, f.eligibleOnly]).toEqual([30, true]);
    expect(feedSearchParams(f).toString()).toBe("pay=30&eligible=1");
    expect(parseFeedParams({ pay: "27" }).minPay).toBeNull();
  });
});
