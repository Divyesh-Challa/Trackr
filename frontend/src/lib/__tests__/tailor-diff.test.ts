import { describe, expect, it } from "vitest";
import { tailorDiff } from "../tailor-diff";

const bullet = (id: string, content: string, text: string, reverted = false) => ({
  bullet_id: id,
  text,
  why: "fits",
  source: { id, heading: "Job", content },
  reverted,
});

describe("tailorDiff", () => {
  it("separates added keywords, missing requirements and reworded bullets", () => {
    const d = tailorDiff({
      bullets: [
        bullet("a", "Built a web app for the club", "Built a React web app for the club"),
        bullet("b", "Wrote Python scripts", "Wrote Python scripts"),
        bullet("c", "Ran tests", "Ran 40 tests with Jest", true),
      ],
      matched_keywords: ["React", "Python", "Jest"],
      gaps: ["Kubernetes"],
    });
    expect(d.added).toEqual(["React"]); // Python was already there; the Jest rewrite was reverted
    expect(d.missing).toEqual(["Kubernetes"]);
    expect(d.changes.map((c) => c.bullet_id)).toEqual(["a"]);
  });

  it("matches whole words and keywords with symbols", () => {
    const d = tailorDiff({ bullets: [bullet("a", "Used C at school", "Used C++ and C# at school")], matched_keywords: ["C++", "C#", "Go"], gaps: [] });
    expect(d.added).toEqual(["C++", "C#"]);
  });
});
