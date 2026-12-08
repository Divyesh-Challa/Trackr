"use client";

import Link from "next/link";
import { Loader2 } from "lucide-react";
import { useAiStatus } from "@/lib/use-ai-status";
import type { AiFeature } from "@/lib/ai";

const LABELS: Record<AiFeature, string> = {
  tailor: "Résumé tailoring",
  cover_letter: "Cover letters",
  screener_answers: "Screener answers",
  assistant: "Scout messages",
  resume_parse: "Résumé import",
  practice_feedback: "Practice feedback",
  interview_question: "Interview questions",
  interview_feedback: "Interview feedback",
  job_match: "AI fit reviews",
  job_question: "Job questions",
};

export default function PlanUsage() {
  const { data: ai, isLoading } = useAiStatus();
  if (isLoading || !ai) {
    return <Loader2 className="h-5 w-5 animate-spin text-slate-500" aria-label="Loading plan" />;
  }
  const features = (Object.keys(LABELS) as AiFeature[]).filter((f) => ai.limits[f] > 0);
  const locked = (Object.keys(LABELS) as AiFeature[]).filter((f) => ai.limits[f] === 0);
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 rounded-xl bg-surface p-4 shadow-sm">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">Current plan</p>
          <p className="text-lg font-medium text-slate-950">{ai.pro ? "Pro" : "Free"}</p>
        </div>
        {ai.pro ? (
          <form action="/api/billing/portal" method="post">
            <button type="submit" className="rounded-lg border border-slate-300 bg-surface px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
              Manage billing
            </button>
          </form>
        ) : (
          <Link href="/pricing" className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover">
            See Pro
          </Link>
        )}
      </div>

      <section aria-labelledby="usage-heading" className="space-y-3">
        <h2 id="usage-heading" className="text-base font-semibold text-slate-900">This month&apos;s AI usage</h2>
        <ul className="divide-y divide-slate-200 rounded-xl bg-surface shadow-sm">
          {features.map((f) => {
            const limit = ai.limits[f];
            const used = Math.min(limit, limit - ai.remaining[f]);
            return (
              <li key={f} className="flex items-center gap-4 px-4 py-3">
                <span className="w-44 shrink-0 text-sm text-slate-800">{LABELS[f]}</span>
                <div
                  role="meter"
                  aria-label={`${LABELS[f]}: ${used} of ${limit} used`}
                  aria-valuemin={0}
                  aria-valuemax={limit}
                  aria-valuenow={used}
                  className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200"
                >
                  <div className="h-full rounded-full bg-accent" style={{ width: `${(used / limit) * 100}%` }} />
                </div>
                <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums text-slate-600">
                  {used} / {limit}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-slate-500">Allowances reset on the 1st.</p>
        {locked.length > 0 && (
          <p className="text-sm text-slate-600">
            Also in Pro: {locked.map((f) => LABELS[f]).join(", ")}.
          </p>
        )}
      </section>
    </div>
  );
}
