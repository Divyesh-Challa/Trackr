import { describe, expect, it } from "vitest";
import { GUIDES, headingId, neighbours, readingMinutes, toc } from "../blog";

describe("blog", () => {
  it("builds a table of contents from level-2 headings only", () => {
    expect(toc("Intro\n## The three terms\n### Not this\n## When postings go up")).toEqual([
      { id: "the-three-terms", text: "The three terms" },
      { id: "when-postings-go-up", text: "When postings go up" },
    ]);
    expect(headingId('Say "I", not "we"')).toBe("say-i-not-we");
  });

  it("estimates reading time at about 220 words a minute, at least one", () => {
    expect(readingMinutes("word ".repeat(660))).toBe(3);
    expect(readingMinutes("short")).toBe(1);
  });

  it("has unique slugs and links neighbours", () => {
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(GUIDES.length);
    const { newer, older } = neighbours(GUIDES[1].slug);
    expect([newer?.slug, older?.slug]).toEqual([GUIDES[0].slug, GUIDES[2].slug]);
    expect(neighbours(GUIDES[0].slug).newer).toBeNull();
  });
});
