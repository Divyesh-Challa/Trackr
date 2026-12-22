import { describe, expect, it } from "vitest";
import { STAGES, activeTool, frameFor, isAppRoute, paletteLinks, publicPath, stageFor } from "@/components/shell/nav";

describe("loop nav", () => {
  it("finds the stage for a tool and for pages under it", () => {
    expect(stageFor("/discover")?.id).toBe("find");
    expect(stageFor("/discover/abc")?.id).toBe("find");
    expect(stageFor("/companies/shopify")?.id).toBe("find");
    expect(stageFor("/board")?.id).toBe("track");
    expect(stageFor("/home")).toBeUndefined();
  });

  it("marks the tool the page belongs to", () => {
    const find = STAGES.find((s) => s.id === "find")!;
    expect(activeTool(find, "/discover")?.href).toBe("/discover");
    expect(activeTool(find, "/companies/acme")?.href).toBe("/companies");
  });

  it("puts every route a stage links to inside the app shell", () => {
    for (const t of STAGES.flatMap((s) => s.tools)) expect(isAppRoute(t.href.split("?")[0])).toBe(true);
  });

  // vercel/next.js#95648: the live landing, once Vercel regenerated it, was server-rendered with the path
  // ["", "index"] and sent the site header and main above the landing's own header.
  it("keeps the landing's own frame when Vercel regenerates it through /index", () => {
    expect(frameFor(publicPath("/index"))).toBe("own");
  });

  it("gives signed-out visitors no signed-in pages in ⌘K", () => {
    const hrefs = paletteLinks(false).map((l) => l.href);
    expect(hrefs).not.toContain("/board");
    expect(hrefs).toContain("/discover");
  });
});
