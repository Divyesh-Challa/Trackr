import { describe, expect, it } from "vitest";
import { groupProgress, nextQuestion, pickToday } from "../practice-roadmap";

const qs = [
  { id: 1, category: "behavioural", discipline: null },
  { id: 2, category: "behavioural", discipline: null },
  { id: 3, category: "fundamentals", discipline: null },
  { id: 4, category: "role", discipline: "software" },
  { id: 5, category: "role", discipline: "data_ml" },
];

describe("practice roadmap", () => {
  it("counts per group and limits role to the field", () => {
    const p = groupProgress(qs, new Set([1, 3]), "software");
    expect(p.map((g) => [g.id, g.answered, g.total, g.complete])).toEqual([
      ["behavioural", 1, 2, false],
      ["fundamentals", 1, 1, true],
      ["role", 0, 1, false],
    ]);
  });
  it("picks the first unanswered question of the least complete group", () => {
    expect(nextQuestion(qs, new Set([1, 3]), "software")?.question.id).toBe(4);
    expect(nextQuestion(qs, new Set([1, 2, 3, 4]), "software")).toBeNull();
  });
  it("rotates today's question through unanswered ones", () => {
    expect(pickToday(qs, new Set([1]), 0)?.id).toBe(2);
    expect(pickToday(qs, new Set([1]), 1)?.id).toBe(3);
    expect(pickToday(qs, new Set(qs.map((q) => q.id)), 9)?.id).toBe(1);
  });
});
