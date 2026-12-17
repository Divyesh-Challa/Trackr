// Intent: the weekly Buffer drafts use only real feed numbers and are always saved as drafts (task brief: saveToDraft true).
import { describe, expect, it } from "vitest";
import { buildFacts, draftInput, guardDraft, templateDraft, weeklyLink, CREATE_DRAFT_MUTATION, type DraftJob } from "../weekly-drafts";

const now = new Date("2026-12-21T15:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const job = (o: Partial<DraftJob>): DraftJob => ({
  company_name: "RBC", city: "Toronto", disciplines: ["software"], job_type: "internship",
  posted_sort: hoursAgo(5), is_repost: false, salary_min: null, ...o,
});

const jobs: DraftJob[] = [
  job({}),
  job({ company_name: "RBC", salary_min: 30 }),
  job({ company_name: "Shopify", city: "Ottawa", disciplines: ["data_ml", "software"], job_type: "coop" }),
  job({ company_name: "Old Co", posted_sort: hoursAgo(24 * 9) }), // older than a week
  job({ company_name: "Repost Co", is_repost: true }),
  job({ company_name: "Acme", job_type: "full_time" }), // open, but not a student role
  job({ company_name: "Vancouver Co", city: "Vancouver" }),
];

describe("buildFacts", () => {
  const f = buildFacts(jobs, now);
  it("counts every open role and company but only the week's new, non-repost student roles", () => {
    expect(f.openRoles).toBe(7);
    expect(f.companies).toBe(6);
    expect(f.newThisWeek).toBe(4);
  });
  it("tallies metros, disciplines, the busiest company and stated pay", () => {
    expect(f.cities).toEqual([{ name: "Toronto", count: 2 }, { name: "Ottawa", count: 1 }, { name: "Vancouver", count: 1 }]);
    expect(f.disciplines).toEqual([{ name: "Software", count: 4 }, { name: "Data & ML", count: 1 }]);
    expect(f.topCompany).toEqual({ name: "RBC", count: 2 });
    expect(f.statedPayPercent).toBe(25);
  });
});

describe("guardDraft", () => {
  const f = buildFacts(jobs, now);
  const link = weeklyLink("https://trackr.example", "linkedin", now);
  it("tags the link with the service, social medium and the week", () => {
    expect(link).toBe(
      "https://trackr.example/discover?type=coop,internship&posted=7&sort=recent&utm_source=linkedin&utm_medium=social&utm_campaign=weekly-2026-12-21"
    );
  });
  it("accepts the template copy", () => {
    expect(guardDraft(templateDraft("linkedin", f, link), "linkedin", f, link)).toEqual({ ok: true });
  });
  it("rejects an invented number", () => {
    const r = guardDraft(`4 new roles and 900 companies hiring ${link}`, "linkedin", f, link);
    expect(r).toEqual({ ok: false, reason: "number 900 is not in the facts" });
  });
  it("rejects a missing link and a Reddit mention", () => {
    expect(guardDraft("4 new roles", "linkedin", f, link)).toEqual({ ok: false, reason: "tagged link must appear exactly once" });
    expect(guardDraft(`4 new roles, see r/uwaterloo on Reddit ${link}`, "linkedin", f, link).ok).toBe(false);
  });
});

describe("Buffer request", () => {
  it("always saves to draft", () => {
    expect(draftInput("chan1", "hi")).toMatchObject({ channelId: "chan1", text: "hi", saveToDraft: true });
    expect(CREATE_DRAFT_MUTATION).toContain("createPost");
  });
});
