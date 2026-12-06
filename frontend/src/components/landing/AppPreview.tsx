import { Search, Sparkles, Package } from "lucide-react";
import type { DiscoveredJob } from "@/types";
import { CompanyLogo } from "@/components/CompanyLogo";
import { MatchBadge } from "@/components/MatchBadge";
import { WORK } from "@/components/shell/nav";
import { termLabel } from "@/lib/feed";

// Illustrative scores: a signed-out visitor has no resume to match against.
const SAMPLE_MATCH = [91, 84, 78, 72, 66];

const where = (job: DiscoveredJob) => job.city || job.locations[0] || "Canada";

/** A still of the signed-in app (sidebar, feed, open job) filled with today's real roles. Not interactive. */
export function AppPreview({ jobs }: { jobs: DiscoveredJob[] }) {
  const rows = jobs.slice(0, 5);
  const open = rows[0];
  if (!open) return null;
  return (
    <figure className="enter [--d:320ms]">
      <figcaption className="sr-only">
        Preview of Trackr: the sidebar, the live feed with skill match scores, and an open job with its apply kit.
      </figcaption>
      <div aria-hidden inert className="pointer-events-none select-none overflow-hidden rounded-xl bg-background shadow-2xl ring-1 ring-slate-900/10">
        <div className="flex h-8 items-center gap-1.5 border-b border-slate-900/[0.06] bg-surface px-3">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          ))}
          <span className="mx-auto rounded-md bg-slate-100 px-3 py-0.5 text-[11px] text-slate-500">trackr / feed</span>
        </div>
        <div className="grid text-left md:grid-cols-[168px_1fr] lg:grid-cols-[168px_1fr_1fr]">
          <aside className="hidden border-r border-slate-900/[0.06] p-3 md:block">
            <p className="px-2 pb-3 font-wordmark text-lg font-semibold text-slate-900">trackr</p>
            {WORK.map(({ href, label, icon: Icon }) => (
              <p
                key={href}
                className={`flex h-8 items-center gap-2.5 rounded-lg px-2 text-[12px] font-medium ${href === "/discover" ? "bg-surface text-slate-900 shadow-sm" : "text-slate-600"}`}
              >
                <Icon className={`h-4 w-4 ${href === "/discover" ? "text-accent" : ""}`} /> {label}
              </p>
            ))}
            <p className="flex h-8 items-center gap-2.5 rounded-lg px-2 text-[12px] font-medium text-slate-600">
              <Sparkles className="h-4 w-4 text-accent" /> Scout
              <span className="ml-auto rounded-full bg-blue-50 px-1.5 text-[9px] font-semibold text-accent">AI</span>
            </p>
          </aside>

          <div className="min-w-0 p-3 sm:p-4">
            <div className="flex items-center gap-2 rounded-lg bg-surface px-3 py-2 text-[12px] text-slate-500 shadow-sm">
              <Search className="h-3.5 w-3.5" /> Firmware, Toronto, fall…
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {["Term", "Location", "Pay & eligibility", "Posted"].map((f) => (
                <span key={f} className="rounded-full bg-surface px-2.5 py-1 text-[11px] text-slate-700 ring-1 ring-slate-900/10">
                  {f}
                </span>
              ))}
            </div>
            <ul className="mt-3 space-y-2">
              {rows.map((job, i) => (
                <li key={job.id} className={`rounded-lg bg-surface p-2.5 shadow-sm ${i === 0 ? "ring-2 ring-accent/60" : ""}`}>
                  <div className="flex items-start gap-2.5">
                    <CompanyLogo name={job.company_name} domain={job.company_domain} className="h-8 w-8" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] text-slate-500">{job.company_name}</p>
                      <p className="truncate text-[13px] font-medium text-slate-900">{job.role_title}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                        <MatchBadge percent={SAMPLE_MATCH[i]} />
                        <span className="truncate">{where(job)}</span>
                        {job.salary && <span className="font-medium text-emerald-700">{job.salary}</span>}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="hidden min-w-0 border-l border-slate-900/[0.06] p-4 lg:block">
            <div className="rounded-lg bg-surface p-4 shadow-sm">
              <div className="flex items-center gap-2.5">
                <CompanyLogo name={open.company_name} domain={open.company_domain} className="h-9 w-9" />
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-medium text-slate-900">{open.company_name}</p>
                  <p className="truncate text-[11px] text-slate-500">{where(open)}</p>
                </div>
              </div>
              <p className="mt-3 text-lg font-semibold leading-snug text-slate-900">{open.role_title}</p>
              <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-slate-200 text-[11px]">
                {[
                  ["Pay", open.salary ?? "Not stated"],
                  ["Term", open.terms.map(termLabel).join(", ") || "Open"],
                ].map(([k, v]) => (
                  <div key={k} className="bg-surface p-2">
                    <dt className="text-slate-500">{k}</dt>
                    <dd className="truncate font-medium text-slate-900">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[12px] font-medium text-accent-ink">
                <Package className="h-3.5 w-3.5" /> Build my apply kit
              </p>
            </div>
            <div className="mt-3 rounded-lg bg-surface p-3 shadow-sm">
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
    </figure>
  );
}
