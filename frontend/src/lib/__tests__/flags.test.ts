import { describe, expect, it } from "vitest";
import { bucketFor, decide } from "../flags";

describe("bucketFor", () => {
  it("is stable and within 0..99", () => {
    expect(bucketFor("beta", "user-1")).toBe(bucketFor("beta", "user-1"));
    for (let i = 0; i < 500; i++) {
      const b = bucketFor("beta", `u${i}`);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThan(100);
    }
  });

  it("is roughly uniform", () => {
    const counts = new Array(10).fill(0);
    const n = 20000;
    for (let i = 0; i < n; i++) counts[Math.floor(bucketFor("beta", `user-${i}`) / 10)]++;
    for (const c of counts) expect(Math.abs(c - n / 10)).toBeLessThan((n / 10) * 0.1);
  });

  it("is independent across keys", () => {
    let same = 0;
    const n = 5000;
    for (let i = 0; i < n; i++) if (bucketFor("a", `u${i}`) === bucketFor("b", `u${i}`)) same++;
    expect(same / n).toBeLessThan(0.03);
  });
});

describe("decide", () => {
  it("override wins both ways", () => {
    expect(decide({ enabled: false, rollout_percent: 0 }, true, "k", "u")).toBe(true);
    expect(decide({ enabled: true, rollout_percent: 100 }, false, "k", "u")).toBe(false);
    expect(decide(null, true, "k", "u")).toBe(true);
  });
  it("needs enabled", () => {
    expect(decide({ enabled: false, rollout_percent: 100 }, null, "k", "u")).toBe(false);
    expect(decide(null, null, "k", "u")).toBe(false);
  });
  it("anonymous only sees 100% flags", () => {
    expect(decide({ enabled: true, rollout_percent: 100 }, null, "k")).toBe(true);
    expect(decide({ enabled: true, rollout_percent: 99 }, null, "k")).toBe(false);
  });
  it("applies the rollout bucket", () => {
    expect(decide({ enabled: true, rollout_percent: 0 }, null, "k", "u")).toBe(false);
    const on = Array.from({ length: 1000 }, (_, i) => decide({ enabled: true, rollout_percent: 30 }, null, "k", `u${i}`)).filter(Boolean).length;
    expect(on).toBeGreaterThan(240);
    expect(on).toBeLessThan(360);
  });
});
