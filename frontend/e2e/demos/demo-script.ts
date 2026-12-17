/**
 * Pure helpers for the demo recorder (e2e/demos.spec.ts): the shape of e2e/demos/scripts.json,
 * its validation, {{token}} filling and the ffmpeg command. No Playwright or network here, so
 * vitest covers it (src/lib/__tests__/demo-script.test.ts).
 */

/** One step inside a beat. Each object carries exactly one key. */
export type Action =
  | { goto: string }
  | { click: { role?: string; name?: string; text?: string; nth?: number } }
  | { scroll: { by: number; ms?: number } }
  | { type: { label: string; text: string } }
  | { wait: number }
  | { waitFor: string }
  | { sheet: { title: string; headers: string[]; rows: string[][] } }
  | { inject: { into: string; html: string } };

export type Beat = {
  /** Drawn on the page for this beat; omitted keeps the previous caption, "" clears it. */
  caption?: string;
  /** Steps run before the caption appears. */
  do?: Action[];
  /** How long the beat stays on screen after its steps, in ms. */
  hold: number;
};

export type DemoScript = {
  id: string;
  /** Launch-plan script number it records (TRL-35). */
  script: number;
  title: string;
  /** The opening line, drawn large at the top for the first `hookMs`. */
  hook: string;
  hookMs?: number;
  /** none: signed out. profile: a fresh signed-in account. board: a signed-in account with tracked applications. */
  seed: "none" | "profile" | "board";
  beats: Beat[];
};

export const MAX_SECONDS = 30;
/** Navigation and typing add time on top of the holds; keep the holds well under the cap. */
export const MAX_HOLD_SECONDS = 24;

const ACTION_KEYS = ["goto", "click", "scroll", "type", "wait", "waitFor", "sheet", "inject"] as const;

export function validateScripts(input: unknown): DemoScript[] {
  if (!Array.isArray(input) || input.length === 0) throw new Error("scripts.json must be a non-empty array");
  const seen = new Set<string>();
  return input.map((raw, i) => {
    const s = raw as Partial<DemoScript>;
    const where = `scripts[${i}]${s?.id ? ` (${s.id})` : ""}`;
    if (!s.id || !/^[a-z0-9-]+$/.test(s.id)) throw new Error(`${where}: id must be lowercase letters, digits and dashes`);
    if (seen.has(s.id)) throw new Error(`${where}: duplicate id`);
    seen.add(s.id);
    if (!Number.isInteger(s.script)) throw new Error(`${where}: script number is required`);
    if (!s.title || !s.hook) throw new Error(`${where}: title and hook are required`);
    if (!["none", "profile", "board"].includes(s.seed ?? "")) throw new Error(`${where}: seed must be none, profile or board`);
    if (!Array.isArray(s.beats) || s.beats.length === 0) throw new Error(`${where}: beats are required`);
    for (const [b, beat] of s.beats.entries()) {
      if (!Number.isFinite(beat.hold) || beat.hold < 300) throw new Error(`${where} beat ${b}: hold must be at least 300 ms`);
      if ((beat.caption ?? "").length > MAX_CAPTION_CHARS) throw new Error(`${where} beat ${b}: caption is over ${MAX_CAPTION_CHARS} characters`);
      for (const action of beat.do ?? []) {
        const keys = Object.keys(action);
        if (keys.length !== 1 || !(ACTION_KEYS as readonly string[]).includes(keys[0])) {
          throw new Error(`${where} beat ${b}: each action has exactly one of ${ACTION_KEYS.join(", ")}`);
        }
      }
    }
    const seconds = holdSeconds(s as DemoScript);
    if (seconds > MAX_HOLD_SECONDS) throw new Error(`${where}: holds add up to ${seconds}s; keep it under ${MAX_HOLD_SECONDS}s so the take stays within ${MAX_SECONDS}s`);
    return s as DemoScript;
  });
}

export const holdSeconds = (s: DemoScript) => s.beats.reduce((t, b) => t + b.hold, 0) / 1000;

/** Replaces {{name}} with its value; an unknown name is an error, so a caption never prints a placeholder. */
export function fill(text: string, tokens: Record<string, string | number>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    if (!(name in tokens)) throw new Error(`Unknown token {{${name}}}`);
    return String(tokens[name]);
  });
}

export function fillDeep<T>(value: T, tokens: Record<string, string | number>): T {
  if (typeof value === "string") return fill(value, tokens) as T;
  if (Array.isArray(value)) return value.map((v) => fillDeep(v, tokens)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fillDeep(v, tokens)])) as T;
  }
  return value;
}

/** Longest caption (before {{tokens}}) that fits the overlay in at most three lines. */
export const MAX_CAPTION_CHARS = 90;

/** H.264 in yuv420p with faststart and no audio, scaled to 1080x1920 and capped at 30 s. */
export function ffmpegArgs(input: string, output: string, startSeconds: number, lengthSeconds = MAX_SECONDS): string[] {
  return [
    "-y", "-ss", startSeconds.toFixed(2), "-i", input,
    "-t", String(Math.min(MAX_SECONDS, Math.max(1, Math.round(lengthSeconds * 100) / 100))),
    "-vf", "scale=1080:1920:flags=lanczos,fps=30,format=yuv420p",
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-profile:v", "high",
    "-movflags", "+faststart", "-an", output,
  ];
}

export function posterArgs(video: string, output: string): string[] {
  return ["-y", "-ss", "2", "-i", video, "-frames:v", "1", "-q:v", "3", output];
}
