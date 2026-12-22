import { describe, expect, it } from "vitest";
import { aboveFloor, isOutsideCs, landingCounts, OPEN_FLOOR, panelRows, PROOF_FLOOR, toCardJobs, type LandingJob } from "../landing-stats";

// Intent: the landing proof band counts, the outside-CS rule (no software, data_ml or security_it tag) and a hero panel of board roles seen 0 to 60 minutes after posting.
const job = (o: Partial<LandingJob>): LandingJob => ({
  source: "greenhouse", title: "Software Developer Co-op", company_name: "Acme", company_domain: "acme.com", city: "Toronto",
  job_type: "coop", disciplines: ["software"], terms: ["S2027"], posted_at: "2026-12-17T17:03:00Z",
  first_seen_at: "2026-12-17T17:09:00Z", list_seen_at: null, is_repost: false, ...o,
});

describe("outside-CS rule", () => {
  it("is true for roles with none of software, data_ml or security_it", () => {
    expect(isOutsideCs({ disciplines: [] })).toBe(true);
    expect(isOutsideCs({ disciplines: ["other"] })).toBe(true);
    expect(isOutsideCs({ disciplines: ["hardware", "mechanical"] })).toBe(true);
  });
  it("is false when any CS tag is present, even beside others", () => {
    expect(isOutsideCs({ disciplines: ["software"] })).toBe(false);
    expect(isOutsideCs({ disciplines: ["hardware", "data_ml"] })).toBe(false);
    expect(isOutsideCs({ disciplines: ["quant", "security_it"] })).toBe(false);
  });
});

describe("landingCounts", () => {
  const jobs = [
    job({}),
    job({ list_seen_at: "2026-12-16T00:00:00Z" }), // a list carried it too
    job({ source: "simplify", list_seen_at: "2026-12-16T00:00:00Z" }),
    job({ source: "simplify", list_seen_at: null }), // not a board source
    job({ disciplines: ["hardware"], terms: ["S2027", "F2027"] }),
    job({ disciplines: ["other"], terms: ["W2027"] }),
  ];
  it("counts board roles that no list has seen", () => {
    expect(landingCounts(jobs).boardOnly).toBe(3);
  });
  it("counts roles outside CS", () => {
    expect(landingCounts(jobs).outsideCs).toBe(2);
  });
  it("counts each role once per term, most roles first", () => {
    expect(landingCounts(jobs).termCounts).toEqual([
      { term: "S2027", n: 5 },
      { term: "F2027", n: 1 },
      { term: "W2027", n: 1 },
    ]);
  });
});

describe("floors", () => {
  it("hides a number under its floor and keeps one at it", () => {
    expect(aboveFloor(99, OPEN_FLOOR)).toBeNull();
    expect(aboveFloor(100, OPEN_FLOOR)).toBe(100);
    expect(aboveFloor(19, PROOF_FLOOR)).toBeNull();
    expect(aboveFloor(20, PROOF_FLOOR)).toBe(20);
  });
});

describe("panelRows", () => {
  const at = (min: number) => `2026-12-17T${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}:00Z`;
  it("takes the four newest board roles with a 0 to 60 minute gap, newest first", () => {
    const jobs = [
      job({ title: "A", posted_at: at(600 + 5), first_seen_at: at(600 + 8) }),
      job({ title: "B", posted_at: at(700 + 1), first_seen_at: at(700 + 3) }),
      job({ title: "C", posted_at: at(800), first_seen_at: at(800 + 61) }), // over an hour
      job({ title: "D", posted_at: at(900 + 10), first_seen_at: at(900 + 4) }), // seen before posted
      job({ title: "E", source: "simplify", posted_at: at(1000 + 1), first_seen_at: at(1000 + 2) }), // list role
      job({ title: "F", posted_at: at(650 + 1), first_seen_at: at(650 + 60) }),
      job({ title: "G", posted_at: at(660 + 1), first_seen_at: at(660 + 4) }),
      job({ title: "H", posted_at: at(670 + 1), first_seen_at: at(670 + 7) }),
      job({ title: "I", posted_at: at(10 + 1), first_seen_at: at(10 + 5) }),
    ];
    const rows = panelRows(jobs);
    expect(rows.map((r) => r.title)).toEqual(["F", "B", "H", "G"]);
    expect(rows.map((r) => r.minutes)).toEqual([59, 2, 6, 3]);
  });
  it("is empty when nothing qualifies", () => {
    expect(panelRows([job({ posted_at: null })])).toEqual([]);
  });
});

describe("toCardJobs", () => {
  it("sorts by posted_at and falls back to first seen, as the feed does", () => {
    const [a, b] = toCardJobs([job({}), job({ posted_at: null })]);
    expect(a.posted_sort).toBe("2026-12-17T17:03:00Z");
    expect(b.posted_sort).toBe("2026-12-17T17:09:00Z");
  });
});
