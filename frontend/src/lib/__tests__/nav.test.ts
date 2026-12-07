import { describe, expect, it } from "vitest";
import { STAGES, activeTool, isAppRoute, paletteLinks, stageFor } from "@/components/shell/nav";

describe("loop nav", () => {
  it("finds the stage for a tool and for pages under it", () => {
    expect(stageFor("/discover")?.id).toBe("find");
    expect(stageFor("/discover/abc")?.id).toBe("find");
    expect(stageFor("/companies/shopify")?.id).toBe("find");
    expect(stageFor("/board")?.id).toBe("track");
    expect(stageFor("/home")).toBeUndefined();
  });

  it("marks Insights only when its query is present", () => {
    const track = STAGES.find((s) => s.id === "track")!;
    expect(activeTool(track, "/board", "")?.label).toBe("Tracker");
    expect(activeTool(track, "/board", "open=1")?.label).toBe("Tracker");
    expect(activeTool(track, "/board", "view=insights")?.label).toBe("Insights");
  });

  it("puts every route a stage links to inside the app shell", () => {
    for (const t of STAGES.flatMap((s) => s.tools)) expect(isAppRoute(t.href.split("?")[0])).toBe(true);
  });

  it("gives signed-out visitors no signed-in pages in ⌘K", () => {
    const hrefs = paletteLinks(false).map((l) => l.href);
    expect(hrefs).not.toContain("/board");
    expect(hrefs).toContain("/discover");
  });
});
