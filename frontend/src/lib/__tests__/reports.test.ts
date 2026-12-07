import { describe, expect, it } from "vitest";
import { monthDate, monthName, narrative, type Figures } from "../reports";

const base: Figures = {
  total: 200, companies: 40, with_pay: 50, median_hourly: 27, hourly_samples: 12, speed_median_min: 18, speed_samples: 25,
  by_discipline: [{ key: "software", count: 120 }], by_city: [{ key: "Toronto", count: 80 }], by_term: [], by_type: [], top_companies: [], by_source: [],
};

describe("reports", () => {
  it("writes sentences only from figures with enough data", () => {
    expect(narrative(base)).toEqual([
      "We saw 200 new roles from 40 companies.",
      "Software led with 120 roles (60% of the month).",
      "Toronto had the most postings of any city, at 80.",
      "25% of postings stated pay.",
      "Among the 12 that gave an hourly rate, the median was $27/hour.",
      "On company boards we watch, we saw a typical new role 18 minutes after it went live.",
    ]);
    const thin = narrative({ ...base, hourly_samples: 3, speed_samples: 5 });
    expect(thin.some((s) => s.includes("/hour") || s.includes("minutes"))).toBe(false);
    expect(narrative({ ...base, total: 0 })).toEqual(["We didn't record any new postings this month."]);
  });

  it("parses month slugs strictly", () => {
    expect(monthDate("2026-11")).toBe("2026-11-01");
    expect(monthDate("2026-13")).toBeNull();
    expect(monthDate("nov")).toBeNull();
    expect(monthName("2026-11-01")).toBe("November 2026");
  });
});
