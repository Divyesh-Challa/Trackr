"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { saveSurveyResponse } from "@/lib/data/survey";
import { logEvent } from "@/lib/events";
import { DISAPPOINTMENT, type Disappointment } from "@/lib/survey";

const field = "w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-slate-900";

/** Four-question day-7 survey on Home. Answered or dismissed, it never comes back for this account. */
export default function SurveyPrompt({ userId }: { userId: string }) {
  const [open, setOpen] = useState(true);
  const [thanks, setThanks] = useState(false);
  const [disappointment, setDisappointment] = useState<Disappointment | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const dismiss = () => {
    setOpen(false);
    void logEvent(createClient(), "survey_dismissed", {});
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!disappointment) return;
    const form = new FormData(e.currentTarget);
    const text = (k: string) => String(form.get(k) ?? "").trim().slice(0, 1000) || null;
    setSaving(true);
    setError(null);
    const { error: err } = await saveSurveyResponse({
      userId,
      disappointment,
      mainBenefit: text("main_benefit"),
      improvement: text("improvement"),
      whoBenefits: text("who_benefits"),
    });
    setSaving(false);
    if (err) {
      setError("Couldn't save your answers. Try again.");
      return;
    }
    void logEvent(createClient(), "survey_answered", {});
    setThanks(true);
  };

  if (thanks) {
    return (
      <div role="status" className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3 text-sm text-slate-800 shadow-sm">
        <p>Thanks. Your answers go straight to the person who builds Trackr.</p>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-2 py-1 font-medium hover:bg-slate-50">Close</button>
      </div>
    );
  }

  return (
    <section aria-labelledby="survey-heading" className="rounded-xl bg-surface p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="survey-heading" className="text-sm font-semibold text-slate-900">Four quick questions about Trackr</h2>
          <p className="mt-0.5 text-sm text-slate-600">You&apos;ve had Trackr for a week. Your answers decide what gets fixed next.</p>
        </div>
        <button type="button" onClick={dismiss} aria-label="Dismiss survey" className="rounded-lg p-1 text-slate-600 hover:bg-slate-50">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <form onSubmit={submit} className="mt-4 space-y-4">
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium text-slate-900">How would you feel if you could no longer use Trackr?</legend>
          {DISAPPOINTMENT.map((o) => (
            <label key={o.value} className="flex items-center gap-2 text-sm text-slate-800">
              <input type="radio" name="disappointment" value={o.value} checked={disappointment === o.value}
                onChange={() => setDisappointment(o.value)} required />
              {o.label}
            </label>
          ))}
        </fieldset>
        <label className="block space-y-1 text-sm font-medium text-slate-900">
          What is the main benefit you get from Trackr?
          <textarea name="main_benefit" rows={2} maxLength={1000} className={`${field} font-normal`} />
        </label>
        <label className="block space-y-1 text-sm font-medium text-slate-900">
          What is one thing we should improve?
          <textarea name="improvement" rows={2} maxLength={1000} className={`${field} font-normal`} />
        </label>
        <label className="block space-y-1 text-sm font-medium text-slate-900">
          Who do you think would benefit most from Trackr?
          <textarea name="who_benefits" rows={2} maxLength={1000} className={`${field} font-normal`} />
        </label>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={!disappointment || saving}
            className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
            {saving ? "Sending…" : "Send answers"}
          </button>
          <button type="button" onClick={dismiss} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
            Not now
          </button>
        </div>
      </form>
    </section>
  );
}
