"use client";

import React, { useState } from "react";
import { tailorDiff } from "@/lib/tailor-diff";
import type { CheckedRewrite } from "@/lib/ai-guard";

/** Tailored vs original bullets, plus what was added for this role, what's still missing and what changed. */
export function TailorPanel({ tailor }: { tailor: { bullets: CheckedRewrite[]; matched_keywords: string[]; gaps: string[] } }) {
  const [view, setView] = useState<"tailored" | "original">("tailored");
  const diff = tailorDiff(tailor);
  const seg = (id: typeof view, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={view === id}
      onClick={() => setView(id)}
      className={`rounded-md px-3 py-1 text-[13px] font-medium ${view === id ? "bg-surface text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Resume version" className="inline-flex rounded-lg bg-slate-100 p-0.5">
        {seg("tailored", "Tailored")}
        {seg("original", "Original")}
      </div>
      <ol role="tabpanel" aria-label={view === "tailored" ? "Tailored bullets" : "Original bullets"} className="list-disc space-y-1.5 pl-5 text-sm text-slate-800">
        {tailor.bullets.map((b) => (
          <li key={b.bullet_id}>{view === "tailored" ? b.text : b.source.content}</li>
        ))}
      </ol>

      <div className="grid gap-4 sm:grid-cols-2">
        <section aria-labelledby="tp-added" className="space-y-1.5">
          <h4 id="tp-added" className="text-xs font-semibold uppercase tracking-wider text-slate-500">Added for this role</h4>
          {diff.added.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {diff.added.map((k) => <li key={k} className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">{k}</li>)}
            </ul>
          ) : (
            <p className="text-[13px] text-slate-600">No new keywords; your wording already named what this job asks for.</p>
          )}
        </section>
        <section aria-labelledby="tp-missing" className="space-y-1.5">
          <h4 id="tp-missing" className="text-xs font-semibold uppercase tracking-wider text-slate-500">Still missing</h4>
          {diff.missing.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {diff.missing.map((k) => <li key={k} className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">{k}</li>)}
            </ul>
          ) : (
            <p className="text-[13px] text-slate-600">Your bullets cover every requirement we found.</p>
          )}
        </section>
      </div>

      <section aria-labelledby="tp-changed" className="space-y-2">
        <h4 id="tp-changed" className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          What changed · {diff.changes.length} of {tailor.bullets.length} reworded
        </h4>
        <ul className="space-y-2">
          {diff.changes.map((b) => (
            <li key={b.bullet_id} className="rounded-lg border border-slate-200 p-3 text-[13px]">
              <p className="text-slate-500 line-through decoration-slate-300">{b.source.content}</p>
              <p className="mt-1 font-medium text-slate-900">{b.text}</p>
              <p className="mt-1 text-slate-600">{b.why}</p>
            </li>
          ))}
        </ul>
        {tailor.bullets.some((b) => b.reverted) && (
          <p className="text-xs text-amber-700">Some rewrites added a number you hadn&apos;t written, so those keep your wording.</p>
        )}
      </section>
    </div>
  );
}
