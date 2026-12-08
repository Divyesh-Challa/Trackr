import { describe, expect, it } from "vitest";
import { matchBars } from "../match-bars";

describe("matchBars", () => {
  it("is null when the match is unknown or the job lists no skills", () => {
    expect(matchBars(["a"], [], null)).toBeNull();
    expect(matchBars([], [], ["a"])).toBeNull();
  });
  it("splits required from nice-to-have", () => {
    expect(matchBars(["a", "b", "c"], ["c"], ["a", "c"])).toEqual({ required: 0.5, nice: 1 });
  });
  it("leaves a group out when it is empty", () => {
    expect(matchBars(["a"], [], [])).toEqual({ required: 0, nice: null });
  });
});
