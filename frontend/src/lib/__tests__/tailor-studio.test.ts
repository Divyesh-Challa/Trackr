import { describe, expect, it } from "vitest";
import { changedBulletIds, downloadTailoring, studioModel, type StudioTailor } from "../tailor-studio";
import type { ResumeBulletRow, ResumeEntryRow } from "../resume";

const entry = (id: string, section: ResumeEntryRow["section"], position: number): ResumeEntryRow => ({
  id, section, title: id, organization: "Org", location: "", start_date: "", end_date: "", tech: "", details: "", position,
});
const bullet = (id: string, entry_id: string, content: string, position = 0): ResumeBulletRow => ({ id, entry_id, section: "experience", heading: "", content, position });

const data = {
  contact: { name: "Ada" },
  entries: [entry("edu", "education", 0), entry("a", "experience", 1), entry("b", "project", 2)],
  bullets: [bullet("a1", "a", "Built an API"), bullet("a2", "a", "Wrote tests", 1), bullet("b1", "b", "Made a game")],
};
const src = (id: string, content: string) => ({ source: { id, heading: "", content } });
const tailor = {
  bullets: [
    { bullet_id: "a1", text: "Built a Python API", why: "x", reverted: false, ...src("a1", "Built an API") },
    { bullet_id: "b1", text: "Made a game", why: "x", reverted: false, ...src("b1", "Made a game") },
  ],
  matched_keywords: ["Python"],
  gaps: [],
} as unknown as StudioTailor;

describe("tailor studio", () => {
  it("highlights only reworded bullets", () => {
    expect([...changedBulletIds(tailor)]).toEqual(["a1"]);
    expect(changedBulletIds(null).size).toBe(0);
  });
  it("original shows every bullet; tailored only the chosen ones, reworded", () => {
    expect(studioModel(data, tailor, "original", new Set()).experience[0].bullets.map((b) => b.text)).toEqual(["Built an API", "Wrote tests"]);
    expect(studioModel(data, tailor, "tailored", new Set()).experience[0].bullets.map((b) => b.text)).toEqual(["Built a Python API"]);
  });
  it("an excluded entry leaves the preview in both views and the download", () => {
    for (const view of ["original", "tailored"] as const) {
      const m = studioModel(data, tailor, view, new Set(["b"]));
      expect(m.projects).toHaveLength(0);
      expect(downloadTailoring(data, tailor, view, new Set(["b"])).bullets.map((b) => b.bullet_id)).not.toContain("b1");
    }
  });
  it("the original download keeps the user's own wording", () => {
    expect(downloadTailoring(data, tailor, "original", new Set()).bullets.map((b) => b.text)).toEqual(["Built an API", "Made a game", "Wrote tests"]);
  });
});
