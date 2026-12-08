import { buildResume, type ResumeBulletRow, type ResumeEntryRow, type ResumeContact, type ResumeModel, type Tailoring } from "./resume";
import { tailorDiff } from "./tailor-diff";
import type { CheckedRewrite } from "./ai-guard";

export type StudioTailor = { bullets: CheckedRewrite[]; matched_keywords: string[]; gaps: string[] };
export type StudioView = "original" | "tailored";
type Data = { contact: ResumeContact; entries: ResumeEntryRow[]; bullets: ResumeBulletRow[] };

/** Education always stays on a tailored resume, so only experience and projects can be left out. */
export const canExclude = (e: ResumeEntryRow) => e.section !== "education";

/** The bullets and wording the tailored version carries; undefined for the original, which needs no rewrite. */
export function studioTailoring(data: Data, tailor: StudioTailor | null, view: StudioView, excluded: ReadonlySet<string>): Tailoring | undefined {
  if (view !== "tailored" || !tailor) return undefined;
  const entryOf = new Map(data.bullets.map((b) => [b.id, b.entry_id]));
  return {
    bullets: tailor.bullets
      .filter((b) => !excluded.has(entryOf.get(b.bullet_id) ?? ""))
      .map((b) => ({ bullet_id: b.bullet_id, text: b.text })),
  };
}

export function studioModel(data: Data, tailor: StudioTailor | null, view: StudioView, excluded: ReadonlySet<string>): ResumeModel {
  const entries = data.entries.filter((e) => !excluded.has(e.id));
  return buildResume(data.contact, entries, data.bullets, studioTailoring(data, tailor, view, excluded));
}

/** What the print route takes: the shown version as an explicit bullet list (the original keeps its own wording). */
export function downloadTailoring(data: Data, tailor: StudioTailor | null, view: StudioView, excluded: ReadonlySet<string>): Tailoring {
  const t = studioTailoring(data, tailor, view, excluded);
  if (t) return t;
  const kept = new Set(data.entries.filter((e) => !excluded.has(e.id)).map((e) => e.id));
  return {
    bullets: [...data.bullets]
      .filter((b) => b.entry_id && kept.has(b.entry_id))
      .sort((a, b) => a.position - b.position)
      .map((b) => ({ bullet_id: b.id, text: b.content })),
  };
}

/** Ids of the bullets whose wording the tailoring changed, for highlighting in the preview. */
export function changedBulletIds(tailor: StudioTailor | null): Set<string> {
  return new Set(tailor ? tailorDiff(tailor).changes.map((b) => b.bullet_id) : []);
}
