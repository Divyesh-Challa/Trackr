"use client";

import React, { useState } from "react";
import { setHeardFrom } from "@/lib/api";
import { HEARD_PROMPT_COOKIE } from "@/lib/first-win";

// Values match the check constraint on signup_sources.heard_from.
const OPTIONS = [
  { v: "friend", label: "A friend" },
  { v: "school", label: "School or club" },
  { v: "linkedin", label: "LinkedIn" },
  { v: "social", label: "TikTok or Instagram" },
  { v: "community", label: "Reddit or Discord" },
  { v: "search", label: "Search" },
  { v: "other", label: "Somewhere else" },
];

/** One-time question for first-win students, shown on their first Home visit and gone once answered or skipped. */
export default function HeardFromPrompt() {
  const [open, setOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // The cookie is what keeps a skip from asking again; an answer is also saved on the account.
  const close = () => {
    document.cookie = `${HEARD_PROMPT_COOKIE}=1; path=/; max-age=31536000; samesite=lax`;
    setOpen(false);
  };
  async function answer(v: string) {
    try {
      await setHeardFrom(v);
      close();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  if (!open) return null;
  return (
    <section aria-labelledby="heard-title" className="space-y-3 rounded-xl bg-surface p-4 shadow-sm">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="heard-title" className="text-sm font-semibold text-slate-900">How did you hear about Trackr?</h2>
        <button type="button" onClick={close} className="text-sm text-slate-500 underline-offset-2 hover:underline">Skip</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {OPTIONS.map((o) => (
          <button key={o.v} type="button" onClick={() => answer(o.v)} className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
            {o.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-slate-600">Optional. It only tells us which channels are worth our time.</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </section>
  );
}
