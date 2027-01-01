import { describe, expect, it } from "vitest";
import { SETUP_STEPS, gradTermFromDate, hidesCitizenOnlyByDefault, matchCountLine, mergeFeedDefaults, picksShown, setupSteps } from "../first-win";

// Intent (TRL-94 setup_steps answer): setup runs Resume, How you heard, Check what we read, What you want,
// Where you can work, Matches, Tailor, Trial card, and Tailor is left out when AI is off or no resume was read.
describe("setup step order", () => {
  it("runs the approved eight steps when tailoring is possible", () => {
    const order = ["Resume", "How you heard about Trackr", "Check what we read", "What you want", "Where you can work", "Matches", "Tailor", "Trial card"];
    expect(setupSteps(true)).toEqual(order);
    expect([...SETUP_STEPS]).toEqual(order);
  });
  it("skips only Tailor when AI is off or the resume was not read", () => {
    expect(setupSteps(false)).toEqual(["Resume", "How you heard about Trackr", "Check what we read", "What you want", "Where you can work", "Matches", "Trial card"]);
  });
});

// Intent: a study or work permit answer turns the feed's eligible-only filter on by default.
describe("work permit answers", () => {
  it("hides citizen-only roles by default for permits and not for citizens or residents", () => {
    expect(hidesCitizenOnlyByDefault("Study permit")).toBe(true);
    expect(hidesCitizenOnlyByDefault("Work permit (PGWP, open)")).toBe(true);
    expect(hidesCitizenOnlyByDefault("Citizen")).toBe(false);
    expect(hidesCitizenOnlyByDefault("Permanent resident")).toBe(false);
    expect(hidesCitizenOnlyByDefault("Other")).toBe(false);
  });
  it("adds eligible=1 to saved feed defaults without dropping the provinces and fields already saved", () => {
    expect(mergeFeedDefaults("province=BC&discipline=data_ml", { eligibleOnly: true })).toBe("province=BC&discipline=data_ml&eligible=1");
    expect(mergeFeedDefaults("province=BC&eligible=1", { eligibleOnly: false })).toBe("province=BC");
    expect(mergeFeedDefaults(null, { eligibleOnly: false })).toBeNull();
  });
});

// Intent: Check what we read prefills graduation from the resume's education dates (W Jan-Apr, S May-Aug, F Sep-Dec).
describe("graduation term from a resume date", () => {
  it.each([
    ["May 2027", "S2027"],
    ["Expected Apr. 2027", "W2027"],
    ["December 2026", "F2026"],
    ["Expected graduation: Aug 2028", "S2028"],
    ["Sept. 2027", "F2027"],
  ])("reads %s as %s", (text, term) => expect(gradTermFromDate(text)).toBe(term));
  it("gives nothing for a bare year or text with no date", () => {
    expect(gradTermFromDate("2027")).toBeNull();
    expect(gradTermFromDate("Present")).toBeNull();
    expect(gradTermFromDate("Marketing 2027")).toBeNull();
    expect(gradTermFromDate("Decision Science, Junior 2027")).toBeNull();
    expect(gradTermFromDate("")).toBeNull();
  });
});

// Intent: setup makes personalization visible (the onboarding study video "I Analyzed 1,240 App Onboarding Flows", "Make personalization visible" at 3:00):
// Matches names the answers that chose its roles, in the words the earlier steps showed.
describe("answers named on Matches", () => {
  it("lists terms, fields, provinces and the eligible-only choice as the student picked them", () => {
    expect(picksShown({ terms: ["S2027"], disciplines: ["data_ml"], provinces: ["BC"], eligibleOnly: true })).toEqual([
      "Summer 2027",
      "Data & ML",
      "British Columbia",
      "Roles you're eligible for",
    ]);
  });
  it("names nothing when nothing was picked", () => {
    expect(picksShown({ terms: [], disciplines: [], provinces: [], eligibleOnly: false })).toEqual([]);
  });
});

// Intent: the same video point: What you want and Where you can work say how many open roles the answers so far leave.
describe("live count of matching roles", () => {
  it("invites a pick when nothing is picked yet", () => {
    expect(matchCountLine(1204, false)).toBe("1,204 open roles right now. Each pick narrows them.");
  });
  it("counts the roles the picks leave, one or many", () => {
    expect(matchCountLine(243, true)).toBe("243 open roles match your picks.");
    expect(matchCountLine(1, true)).toBe("1 open role matches your picks.");
  });
  it("says Matches will widen to the whole feed when the picks leave nothing", () => {
    expect(matchCountLine(0, true)).toBe("No open roles match all of these yet. Your top matches will come from the whole feed.");
  });
});
