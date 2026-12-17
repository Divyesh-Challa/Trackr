import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ffmpegArgs, fill, holdSeconds, validateScripts } from "../../../e2e/demos/demo-script";

// Intent: TRL-35's recorder spec - one JSON file holds six scripts, each short enough for a 30 s H.264 take.
const file = JSON.parse(readFileSync(path.join(__dirname, "../../../e2e/demos/scripts.json"), "utf8"));
const base = { id: "x", script: 1, title: "t", hook: "h", seed: "none", beats: [{ hold: 1000 }] };

describe("demo scripts", () => {
  it("scripts.json holds scripts 1, 2, 4, 5, 6, 7 and 9, each within the 30 s cap", () => {
    const scripts = validateScripts(file);
    expect(scripts.map((s) => s.script)).toEqual([1, 2, 4, 5, 6, 7, 9]);
    for (const s of scripts) expect(holdSeconds(s)).toBeLessThanOrEqual(24);
  });

  it("rejects holds that would push a take past 30 s", () => {
    expect(() => validateScripts([{ ...base, beats: [{ hold: 20000 }, { hold: 6000 }] }])).toThrow(/holds add up to 26s/);
  });

  it("rejects an action with two keys and a caption too long to fit", () => {
    expect(() => validateScripts([{ ...base, beats: [{ hold: 1000, do: [{ wait: 1, goto: "/" }] }] }])).toThrow(/exactly one/);
    expect(() => validateScripts([{ ...base, beats: [{ hold: 1000, caption: "x".repeat(91) }] }])).toThrow(/over 90/);
  });

  it("fills tokens and refuses an unknown one, so a caption never prints a placeholder", () => {
    expect(fill("{{n}} roles at {{c}}", { n: "565", c: 184 })).toBe("565 roles at 184");
    expect(() => fill("{{missing}}", {})).toThrow(/Unknown token/);
  });

  it("trims the take to its own length when shorter than the cap", () => {
    expect(ffmpegArgs("a", "b", 2, 21.5).join(" ")).toContain("-t 21.5");
    expect(ffmpegArgs("a", "b", 2, 99).join(" ")).toContain("-t 30");
  });

  it("encodes H.264 yuv420p, faststart, no audio, 1080x1920, at most 30 s", () => {
    const args = ffmpegArgs("in.webm", "out.mp4", 1.5).join(" ");
    expect(args).toContain("-c:v libx264");
    expect(args).toContain("format=yuv420p");
    expect(args).toContain("scale=1080:1920");
    expect(args).toContain("-movflags +faststart");
    expect(args).toContain("-an");
    expect(args).toContain("-t 30");
  });
});
