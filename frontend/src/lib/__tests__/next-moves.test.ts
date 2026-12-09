import { describe, expect, it } from "vitest";
import { nextMoves, weekDots } from "../next-moves";

const today = new Date("2026-12-07T15:00:00Z");
const app = (over: Partial<Parameters<typeof nextMoves>[0]["apps"][number]>) => ({
  id: "a",
  job_id: null,
  company_name: "Acme",
  role_title: "Dev Intern",
  status: "wishlist",
  deadline_at: null,
  applied_at: null,
  ...over,
});
const done = { hasResume: true, alertsOn: true, hasToken: true, today };

describe("nextMoves", () => {
  it("puts a missing résumé and close deadlines first, capped at the limit", () => {
    const moves = nextMoves({
      ...done,
      hasResume: false,
      alertsOn: false,
      apps: [app({ id: "1", deadline_at: "2026-12-09", job_id: "j1" }), app({ id: "2", deadline_at: "2026-12-30" })],
    }, 2);
    expect(moves.map((m) => m.id)).toEqual(["resume", "due-1"]);
    expect(moves[1].href).toBe("/discover/j1");
  });

  it("suggests a follow-up only after 14 quiet days", () => {
    const apps = [app({ id: "q", status: "applied", applied_at: "2026-11-20" }), app({ id: "r", status: "applied", applied_at: "2026-12-01" })];
    expect(nextMoves({ ...done, apps }).map((m) => m.id)).toEqual(["quiet-q"]);
  });

  it("returns nothing when there is nothing to do", () => {
    expect(nextMoves({ ...done, apps: [app({ status: "interviewing" })] })).toEqual([]);
  });
});

describe("weekDots", () => {
  it("marks Toronto days with activity", () => {
    const d = weekDots(["2026-12-07", "2026-12-05T03:00:00Z"], today);
    expect(d.map((x) => x.day)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"]);
    // 03:00 UTC on the 5th is the evening of the 4th in Toronto.
    expect(d.filter((x) => x.active).map((x) => x.day)).toEqual(["2026-12-04", "2026-12-07"]);
  });
});
