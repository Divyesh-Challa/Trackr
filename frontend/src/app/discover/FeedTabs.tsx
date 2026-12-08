"use client";

import React from "react";

export function FeedTabs({ hidden, onChange }: { hidden: boolean; onChange: (hidden: boolean) => void }) {
  return (
            <div role="group" aria-label="Which listings" className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-1 text-[13px] font-medium">
              {[
                { hidden: false, label: "Feed" },
                { hidden: true, label: "Hidden" },
              ].map((v) => (
                <button
                  key={v.label}
                  type="button"
                  aria-pressed={hidden === v.hidden}
                  onClick={() => onChange(v.hidden)}
                  className={`flex-1 min-h-10 md:min-h-0 rounded-lg px-3 py-1.5 transition ${
                    hidden === v.hidden ? "bg-surface text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
  );
}
