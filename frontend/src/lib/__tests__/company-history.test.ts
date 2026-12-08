import { describe, expect, it } from "vitest";
import { hasHistory } from "../company-history";

const m = (...c: number[]) => c.map((count, i) => ({ month: `2026-${String(i + 1).padStart(2, "0")}`, count }));

describe("hasHistory", () => {
  it("hides the chart without enough data", () => {
    expect(hasHistory([])).toBe(false);
    expect(hasHistory(m(9, 0, 0))).toBe(false);
    expect(hasHistory(m(2, 1, 0))).toBe(false);
  });
  it("shows it once two months and five postings exist", () => {
    expect(hasHistory(m(3, 0, 2))).toBe(true);
  });
});
