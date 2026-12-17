"use client";

import React, { useState } from "react";
import { setHeardFrom } from "@/lib/api";
import { logEvent } from "@/lib/events";
import { createClient } from "@/lib/supabase/client";
import { HEARD_FROM_OPTIONS } from "@/lib/first-win";

/** One-time question for first-win students, shown on their first Home visit and gone once answered or skipped. */
export default function HeardFromPrompt() {
  const [open, setOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // A skip is an event on the account, so it holds across devices; an answer is kept on signup_sources.
  const skip = () => {
    setOpen(false);
    void logEvent(createClient(), "heard_prompt_dismissed", {});
  };
  async function answer(v: string) {
    try {
      await setHeardFrom(v);
      setOpen(false);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  if (!open) return null;
  return (
    <section aria-labelledby="heard-title" className="space-y-3 rounded-xl bg-surface p-4 shadow-sm">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="heard-title" className="text-sm font-semibold text-slate-900">How did you hear about Trackr?</h2>
        <button type="button" onClick={skip} className="text-sm text-slate-500 underline-offset-2 hover:underline">Skip</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {HEARD_FROM_OPTIONS.map((o) => (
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
