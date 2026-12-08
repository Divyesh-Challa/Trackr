"use client";

import React from "react";
import type { FeedTabCounts } from "@/lib/feed";

export type FeedTab = "foryou" | "saved" | "applied" | "hidden";

const TABS: { id: FeedTab; label: string }[] = [
  { id: "foryou", label: "For you" },
  { id: "saved", label: "Saved" },
  { id: "applied", label: "Applied" },
  { id: "hidden", label: "Hidden" },
];

/** For you / Saved / Applied / Hidden with real row counts. The tab lives in the URL (?tab=). */
export function FeedTabs({
  active,
  counts,
  onChange,
}: {
  active: FeedTab;
  counts: FeedTabCounts;
  onChange: (tab: FeedTab) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Which listings"
      className="flex gap-1 overflow-x-auto border-b border-slate-200 text-[13px] font-medium"
    >
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={active === t.id}
          onClick={() => onChange(t.id)}
          className={`-mb-px inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            active === t.id
              ? "border-slate-950 text-slate-950"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          {t.label}
          <span className="font-mono text-xs text-slate-500">
            {counts[t.id].toLocaleString()}
          </span>
        </button>
      ))}
    </div>
  );
}
