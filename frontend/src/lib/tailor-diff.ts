import type { CheckedRewrite } from "./ai-guard";

export type TailorDiff = {
  /** Job keywords the rewrites now name that the user's original wording didn't. */
  added: string[];
  /** Job requirements none of the user's bullets cover. */
  missing: string[];
  /** Bullets whose wording changed (reverted ones kept the original, so they aren't changes). */
  changes: CheckedRewrite[];
};

const has = (text: string, keyword: string) =>
  new RegExp(`(^|[^a-z0-9])${keyword.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(text);

export function tailorDiff(r: { bullets: CheckedRewrite[]; matched_keywords: string[]; gaps: string[] }): TailorDiff {
  const changes = r.bullets.filter((b) => !b.reverted && b.text.trim() !== b.source.content.trim());
  const before = r.bullets.map((b) => b.source.content).join(" ").toLowerCase();
  const after = changes.map((b) => b.text).join(" ").toLowerCase();
  return {
    added: r.matched_keywords.filter((k) => !has(before, k) && has(after, k)),
    missing: r.gaps,
    changes,
  };
}
