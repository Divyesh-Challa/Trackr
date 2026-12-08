import { describe, expect, it } from "vitest";
import { appliedAtOnCreate, clientToday, markSubmitted, moveTo, todayIn } from "../application-lifecycle";

// 2026-12-09 01:00 UTC is still Dec 8 in Toronto and Vancouver.
const LATE_EVENING = new Date("2026-12-09T01:00:00Z");

describe("todayIn", () => {
  it("uses the user's zone, not UTC", () => {
    expect(todayIn("America/Toronto", LATE_EVENING)).toBe("2026-12-08");
    expect(todayIn("America/Vancouver", LATE_EVENING)).toBe("2026-12-08");
    expect(todayIn("Asia/Kolkata", LATE_EVENING)).toBe("2026-12-09");
  });
  it("falls back to Toronto for a missing or unknown zone", () => {
    expect(todayIn(null, LATE_EVENING)).toBe("2026-12-08");
    expect(todayIn("Mars/Olympus", LATE_EVENING)).toBe("2026-12-08");
  });
});

describe("clientToday", () => {
  it("trusts a plausible local date from the client", () => {
    expect(clientToday("2026-12-08", null, LATE_EVENING)).toBe("2026-12-08");
    expect(clientToday("2026-12-09", null, LATE_EVENING)).toBe("2026-12-09");
  });
  it("rejects junk and far-off dates", () => {
    for (const bad of ["2020-01-01", "2026-13-40", "yesterday", 20261208, undefined]) {
      expect(clientToday(bad, "America/Toronto", LATE_EVENING)).toBe("2026-12-08");
    }
  });
});

describe("status moves", () => {
  const today = "2026-12-08";
  it("new wishlist cards have no applied date; anything else is applied today", () => {
    expect(appliedAtOnCreate("wishlist", today)).toBeNull();
    expect(appliedAtOnCreate("applied", today)).toBe(today);
    expect(appliedAtOnCreate("interviewing", today)).toBe(today);
  });
  it("the first move out of the wishlist records the date", () => {
    expect(moveTo({ applied_at: null }, "applied", today)).toEqual({ status: "applied", applied_at: today });
    expect(moveTo({ applied_at: null }, "oa", today)).toEqual({ status: "oa", applied_at: today });
  });
  it("never overwrites a date the user already has, and wishlist moves record nothing", () => {
    expect(moveTo({ applied_at: "2026-11-01" }, "offer", today)).toEqual({ status: "offer" });
    expect(moveTo({ applied_at: null }, "wishlist", today)).toEqual({ status: "wishlist" });
  });
  it("a submission moves wishlist to applied and keeps later stages", () => {
    expect(markSubmitted({ status: "wishlist", applied_at: null }, today)).toEqual({ status: "applied", applied_at: today });
    expect(markSubmitted({ status: "interviewing", applied_at: "2026-11-01" }, today)).toEqual({ status: "interviewing" });
    expect(markSubmitted({ status: "applied", applied_at: null }, today)).toEqual({ status: "applied", applied_at: today });
  });
});
