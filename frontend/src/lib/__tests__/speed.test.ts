import { describe, expect, it } from "vitest";
import { formatSeenAfter, seenAfterMinutes } from "../speed";

describe("seenAfterMinutes", () => {
  const posted = "2026-12-04T14:03:20Z";
  it("measures a company-board posting", () => {
    expect(seenAfterMinutes("greenhouse", posted, "2026-12-04T14:30:50Z")).toBe(27);
  });
  it("ignores aggregator dates, date-only dates and missing dates", () => {
    expect(seenAfterMinutes("simplify", posted, "2026-12-04T14:30:00Z")).toBeNull();
    expect(seenAfterMinutes("lever", "2026-12-04T00:00:00Z", "2026-12-04T03:00:00Z")).toBeNull();
    expect(seenAfterMinutes("lever", null, "2026-12-04T03:00:00Z")).toBeNull();
  });
  it("ignores gaps over a day and clock skew", () => {
    expect(seenAfterMinutes("ashby", posted, "2026-12-05T14:04:00Z")).toBeNull();
    expect(seenAfterMinutes("ashby", posted, "2026-12-04T14:00:00Z")).toBeNull();
  });
});

describe("formatSeenAfter", () => {
  it("formats minutes and hours", () => {
    expect(formatSeenAfter(0)).toBe("under a minute");
    expect(formatSeenAfter(27)).toBe("27 min");
    expect(formatSeenAfter(185)).toBe("3h");
  });
});
