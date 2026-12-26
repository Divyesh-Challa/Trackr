import { describe, expect, it } from "vitest";
import { feedSearchParams, minPayFilter, parseFeedParams, publicFeedCacheKey, withVisitorDefaults } from "../feed";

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

// TRL-98: visitors with no saved targets open /discover on Software and Data & ML roles.
describe("visitor default feed", () => {
  it("opens a bare /discover on Software and Data & ML, and tolerates tracking params", () => {
    for (const params of [{}, { utm_source: "landing" }]) {
      const { filters, techDefault } = withVisitorDefaults(params, parseFeedParams(params));
      expect(techDefault).toBe(true);
      expect(filters.disciplines).toEqual(["software", "data_ml"]);
    }
  });
  it("leaves any choice the visitor made alone, including all=1", () => {
    for (const params of [{ all: "1" }, { discipline: "hardware" }, { q: "rf" }, { sort: "recent" }, { province: "BC" }, { page: "2" }]) {
      const { filters, techDefault } = withVisitorDefaults(params, parseFeedParams(params));
      expect(techDefault).toBe(false);
      expect(filters).toEqual(parseFeedParams(params));
    }
  });
  it("shares a public cache key with the explicit tech filter", () => {
    const { filters } = withVisitorDefaults({}, parseFeedParams({}));
    expect(publicFeedCacheKey(filters)).toBe(publicFeedCacheKey(parseFeedParams({ discipline: "data_ml,software" })));
    expect(publicFeedCacheKey(parseFeedParams({ all: "1" }))).toBe("default");
  });
});
