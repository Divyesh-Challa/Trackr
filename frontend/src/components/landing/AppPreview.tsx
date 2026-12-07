"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { Search, Sparkles, Package } from "lucide-react";
import type { DiscoveredJob } from "@/types";
import { CompanyLogo } from "@/components/CompanyLogo";
import { MatchPill } from "@/components/MatchBadge";
import { WORK } from "@/components/shell/nav";
import { termLabel } from "@/lib/feed";

// Illustrative scores: a signed-out visitor has no resume to match against.
const SAMPLE_MATCH = [91, 84, 78, 72, 66];

const where = (job: DiscoveredJob) => job.city || job.locations[0] || "Canada";

/** The signed-in app (sidebar, feed, open job) filled with today's real roles; the selection walks down the feed. Not interactive. */
export function AppPreview({ jobs }: { jobs: DiscoveredJob[] }) {
  const rows = jobs.slice(0, 5);
  const reduce = useReducedMotion();
  const [sel, setSel] = useState(0);
  useEffect(() => {
    if (reduce || rows.length < 2) return;
    const id = setInterval(() => setSel((i) => (i + 1) % rows.length), 2800);
    return () => clearInterval(id);
  }, [reduce, rows.length]);
  const open = rows[sel] ?? rows[0];
  if (!open) return null;
  return (
    <figure className="enter [--d:320ms]">
      <figcaption className="sr-only">
        Preview of Trackr: the sidebar, the live feed with skill match scores, and an open job with its apply kit.
      </figcaption>
      <div aria-hidden inert className="pointer-events-none select-none overflow-hidden rounded-xl bg-background shadow-xl ring-1 ring-slate-900/10">
        <div className="flex h-8 items-center gap-1.5 px-3">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          ))}
          <span className="mx-auto rounded-md bg-slate-100 px-3 py-0.5 text-[11px] text-slate-500">trackr / feed</span>
        </div>
        <div className="flex text-left">
          <aside className="hidden w-[168px] shrink-0 p-3 md:block">
            <p className="px-2 pb-3 font-wordmark text-lg font-semibold text-slate-900">trackr</p>
            {WORK.map(({ href, label, icon: Icon }) => (
              <p
                key={href}
                className={`flex h-8 items-center gap-2.5 rounded-lg px-2 text-[12px] font-medium ${href === "/discover" ? "bg-surface text-slate-950 shadow-sm" : "text-slate-600"}`}
              >
                <Icon className="h-4 w-4" /> {label}
              </p>
            ))}
            <p className="flex h-8 items-center gap-2.5 rounded-lg px-2 text-[12px] font-medium text-slate-600">
              <Sparkles className="h-4 w-4 text-accent" /> Scout
              <span className="ml-auto rounded-full bg-blue-50 px-1.5 text-[9px] font-semibold text-accent">AI</span>
            </p>
          </aside>

          {/* The white working panel, as in the app. */}
          <div className="m-2 grid min-w-0 flex-1 overflow-hidden rounded-lg bg-surface shadow-sm md:ml-0 lg:grid-cols-[1fr_1fr]">
            <div className="min-w-0 p-3 sm:p-4">
              <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-[12px] text-slate-500">
                <Search className="h-3.5 w-3.5" /> Firmware, Toronto, fall…
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-50">
                  Term <span className="rounded-full bg-slate-50/20 px-1 text-[10px]">1</span>
                </span>
                {["Location", "Pay & eligibility", "Posted"].map((f) => (
                  <span key={f} className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-700">
                    {f}
                  </span>
                ))}
              </div>
              <ul className="divide-y divide-slate-200">
                {rows.map((job, i) => (
                  <li key={job.id} className={`flex items-start gap-2.5 px-2 py-2.5 transition-colors duration-500 ${i === sel ? "bg-blue-50" : ""}`}>
                    <CompanyLogo name={job.company_name} domain={job.company_domain} className="h-8 w-8" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className={`truncate text-[13px] font-medium transition-colors duration-500 ${i === sel ? "text-accent" : "text-slate-950"}`}>{job.role_title}</p>
                        <MatchPill percent={SAMPLE_MATCH[i]} />
                      </div>
                      <p className="truncate text-[11px] font-medium text-slate-700">{job.company_name}</p>
                      <p className="mt-0.5 truncate font-mono text-[10.5px] text-slate-500">
                        {where(job)}
                        {job.salary && <span className="font-medium text-slate-900"> · {job.salary}</span>}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div key={open.id} className="step-row hidden min-w-0 border-l border-slate-200 p-4 lg:block">
              <div className="flex items-center gap-2.5">
                <CompanyLogo name={open.company_name} domain={open.company_domain} className="h-9 w-9" />
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-medium text-slate-900">{open.company_name}</p>
                  <p className="truncate text-[11px] text-slate-500">{where(open)}</p>
                </div>
              </div>
              <p className="mt-3 text-lg font-medium leading-snug text-slate-950">{open.role_title}</p>
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-slate-950 px-3 py-1.5 text-[12px] font-medium text-background">
                <Package className="h-3.5 w-3.5" /> Build my apply kit
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-[11px]">
                {[
                  ["Pay", open.salary ?? "Not stated"],
                  ["Term", open.terms.map(termLabel).join(", ") || "Open"],
                ].map(([k, v]) => (
                  <div key={k} className="min-w-0">
                    <dt className="text-slate-500">{k}</dt>
                    <dd className="truncate font-medium text-slate-900">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-4 border-t border-slate-200 pt-3">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-900">
                  <Sparkles className="h-3.5 w-3.5 text-accent" /> Scout
                </p>
                <p className="mt-1.5 text-[12px] leading-relaxed text-slate-700">
                  Your embedded C project lines up with this role. I drafted three bullets from your resume. Nothing added
                  that you haven&apos;t done.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}
