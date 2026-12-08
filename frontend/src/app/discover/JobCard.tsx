"use client";

import React from "react";
import Link from "next/link";
import { Check, FileText, Flame, Plus, RotateCcw, ShieldAlert, Sparkles, Zap } from "lucide-react";
import { matchBars } from "@/lib/match-bars";
import { useAiStatus } from "@/lib/use-ai-status";
import { CompanyLogo } from "@/components/CompanyLogo";
import { MatchPill } from "@/components/MatchBadge";
import { formatSeenAfter } from "@/lib/speed";
import { termLabel } from "@/lib/feed";
import type { DiscoveredJob } from "@/types";

export function postedAgo(iso: string | null) {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  // New postings arrive within minutes, so the first hour gets minute-level precision.
  if (ms < 3_600_000) return `${Math.max(1, Math.floor(ms / 60_000))}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  const days = Math.floor(ms / 86_400_000);
  if (days === 1) return "yesterday";
  if (days < 60) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}


const isNew = (iso: string | null) => Boolean(iso) && Date.now() - new Date(iso!).getTime() < 2 * 86_400_000;

export function placeLabel(job: DiscoveredJob) {
  if (job.locations.length > 1) return `${job.locations[0]} +${job.locations.length - 1}`;
  return job.locations[0] ?? ([job.city, job.province].filter(Boolean).join(", ") || "Canada");
}


/** The row's one line of facts: place, work mode and term. Pay is added after, in ink. Program and company size live in the detail panel. */
function cardFacts(job: DiscoveredJob): string[] {
  return [
    placeLabel(job),
    job.work_model && job.work_model[0] + job.work_model.slice(1).toLowerCase(),
    ...job.terms.map(termLabel),
  ].filter((f): f is string => Boolean(f));
}

/** Eligibility limits worth seeing before clicking in. */
export function eligibilityFlags(job: DiscoveredJob): string[] {
  return [
    job.citizenship_required && "Citizens / PR only",
    job.clearance_required && "Security clearance",
    job.min_gpa != null && `GPA ${job.min_gpa.toFixed(2).replace(/0$/, "")}+`,
  ].filter((f): f is string => Boolean(f));
}

export function JobCard({
  job,
  selected,
  tracked,
  onSelect,
  signedIn = false,
  onTrack,
}: {
  job: DiscoveredJob;
  selected: boolean;
  tracked: boolean;
  onSelect: () => void;
  signedIn?: boolean;
  /** Adds the job to the tracker's wishlist. */
  onTrack?: () => void;
}) {
  const flags = eligibilityFlags(job);
  const fresh = isNew(job.posted_at);
  const bars = matchBars(job.skills, job.skills_preferred, job.match_have);
  const { data: ai } = useAiStatus(signedIn);
  const label = `${job.role_title} at ${job.company_name}`;
  const act =
    "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
  return (
    <div className={`transition-colors ${selected ? "bg-blue-50" : "hover:bg-slate-50"}`}>
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className="w-full px-4 py-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
    >
      <div className="flex items-start gap-3">
        <CompanyLogo name={job.company_name} domain={job.company_domain} className="h-10 w-10" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h2 className={`line-clamp-2 text-[15px] font-semibold leading-snug ${selected ? "text-accent" : "text-slate-950"}`}>{job.role_title}</h2>
            {job.match_percent != null && <MatchPill percent={job.match_percent} />}
          </div>
          <p className="mt-0.5 truncate text-[13px] font-medium text-slate-700">{job.company_name}</p>
          {/* Flex-wrap so the line breaks between facts, never inside one. */}
          <p className="mt-1 flex flex-wrap text-[13px] leading-relaxed text-slate-600">
            {cardFacts(job).map((fact, i) => (
              <span key={fact} className="whitespace-nowrap">
                {i > 0 && <span aria-hidden className="mx-1.5 text-slate-400">·</span>}
                {fact}
              </span>
            ))}
            {job.salary && (
              <span className="whitespace-nowrap font-medium text-slate-900">
                <span aria-hidden className="mx-1.5 font-normal text-slate-400">·</span>
                {job.salary}
              </span>
            )}
          </p>
          {/* Time first, then signals; right padding keeps clear of the hide button. */}
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pr-8 text-xs">
            {job.posted_at && (
              <span className={fresh ? "font-medium text-emerald-700" : "text-slate-500"}>
                {fresh && "New · "}
                {postedAgo(job.posted_at)}
              </span>
            )}
            {tracked && (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                <Check className="h-3.5 w-3.5" aria-hidden /> Tracked
              </span>
            )}
            {flags.map((f) => (
              <span key={f} className="inline-flex items-center gap-1 font-medium text-rose-700">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden /> {f}
              </span>
            ))}
            {job.seen_after_min != null && (
              <span className="inline-flex items-center gap-1 font-medium text-accent">
                <Zap className="h-3.5 w-3.5" aria-hidden /> Seen {formatSeenAfter(job.seen_after_min)} after posting
              </span>
            )}
            {(job.trackers_week ?? 0) >= 2 && (
              <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                <Flame className="h-3.5 w-3.5" aria-hidden /> {job.trackers_week} tracking
              </span>
            )}
            {job.is_repost && (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reposted
              </span>
            )}
          </p>
          {bars && (
            <div className="mt-2 flex max-w-xs gap-4" role="group" aria-label="Skill match">
              <Bar label="Required" value={bars.required} />
              <Bar label="Nice to have" value={bars.nice} />
            </div>
          )}
        </div>
      </div>
    </button>
    {signedIn && (
      <div className="flex flex-wrap items-center gap-1 pb-2.5 pl-[4.25rem] pr-10">
        {ai?.enabled && ai.allowed && (
          <button
            type="button"
            aria-label={`Ask Scout about ${label}`}
            onClick={() =>
              window.dispatchEvent(new CustomEvent("scout:open", { detail: `Is ${job.role_title} at ${job.company_name} a good fit for me?` }))
            }
            className={act}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden /> Ask Scout
          </button>
        )}
        <Link href={`/resume/tailor?job=${job.id}`} aria-label={`Tailor your resume for ${label}`} className={act}>
          <FileText className="h-3.5 w-3.5" aria-hidden /> Tailor
        </Link>
        {!tracked && onTrack && (
          <button type="button" aria-label={`Track ${label}`} onClick={onTrack} className={act}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> Track
          </button>
        )}
      </div>
    )}
    </div>
  );
}

function Bar({ label, value }: { label: string; value: number | null }) {
  if (value == null) return null;
  const pct = Math.round(value * 100);
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-2 text-[11px] text-slate-500">
        <span className="truncate">{label}</span>
        <span className="font-mono">{pct}%</span>
      </div>
      <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-slate-900" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
