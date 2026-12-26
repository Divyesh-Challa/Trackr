"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import {
  Check,
  ExternalLink,
  Flag,
  Loader2,
  MapPin,
  Plus,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { CompanyLogo } from "@/components/CompanyLogo";
import { formatSeenAfter } from "@/lib/speed";
import { createApplication } from "@/lib/api";
import { inviteIfFirstApplied } from "@/lib/tracker-hooks";
import { logApplyClick } from "@/lib/events";
import { fetchJobDescription } from "@/lib/data/job-description";
import { companySlug, termLabel } from "@/lib/feed";
import type { DiscoveredJob } from "@/types";
import JobAi from "./JobAi";
import ApplyKit from "./ApplyKit";
import { SkillMatch } from "./SkillMatch";
import { placeLabel, trackInput } from "@/lib/track-input";
import { eligibilityFlags, postedAgo } from "./JobCard";
import { COMPANY_SIZE, PROGRAM_LABELS, AUTOFILL_SOURCES, SOURCE_LABELS } from "./labels";
import { ReportDialog } from "./ReportDialog";

const TRACK_PARAM = "track";

/** Where a visitor lands after signing in: the job's own page, which saves it to their board on arrival. */
export function signInToTrackPath(jobId: string): string {
  return `/discover/${jobId}?${TRACK_PARAM}=wishlist`;
}

/** A single job on its own page (/discover/[id]), with the same track buttons as the feed. */
export function JobPage({ job, signedIn, initiallyTracked }: { job: DiscoveredJob; signedIn: boolean; initiallyTracked: boolean }) {
  const [tracked, setTracked] = useState(initiallyTracked);
  const track = useMutation({
    mutationFn: (status: "WISHLIST" | "APPLIED") => createApplication(trackInput(job, status)),
    onSuccess: (_data, status) => {
      setTracked(true);
      if (status === "APPLIED") void inviteIfFirstApplied();
    },
    onError: (err: Error) => {
      if (err.message.includes("duplicate key")) setTracked(true);
    },
  });
  // A visitor who pressed "Sign in to track this" comes back here with ?track=wishlist once sign-in and setup end.
  // The ref keeps a re-render from saving twice; a duplicate row is already treated as tracked.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !signedIn) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get(TRACK_PARAM) !== "wishlist") return;
    resumed.current = true;
    url.searchParams.delete(TRACK_PARAM);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    if (!initiallyTracked) track.mutate("WISHLIST");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);
  return (
    <JobDetail
      job={job}
      signedIn={signedIn}
      tracked={tracked}
      tracking={track.isPending}
      trackError={track.isError && !track.error.message.includes("duplicate key") ? track.error.message : null}
      onTrack={(status) => track.mutate(status)}
      TitleTag="h1"
    />
  );
}

export function JobDetail({
  job,
  TitleTag = "h2",
  signedIn,
  tracked,
  onTrack,
  tracking,
  trackError,
}: {
  job: DiscoveredJob;
  /** h1 on the standalone job page, h2 inside the Discover panel. */
  TitleTag?: "h1" | "h2";
  signedIn: boolean;
  tracked: boolean;
  onTrack: (status: "WISHLIST" | "APPLIED") => void;
  tracking: boolean;
  trackError: string | null;
}) {
  // Description headings sit one level under the title, wherever the title level is.
  const Section = TitleTag === "h1" ? "h2" : "h3";
  const Sub = TitleTag === "h1" ? "h3" : "h4";
  const pathname = usePathname();
  const [reportOpen, setReportOpen] = useState(false);
  const { data: description, isLoading } = useQuery({
    queryKey: ["job-description", job.id],
    queryFn: () => fetchJobDescription(job.id),
    // The job page already has the description, so it renders on the server for search engines.
    initialData: job.description || undefined,
    staleTime: Infinity,
  });

  const facts = [
    { label: "Pay", value: job.salary ?? "Not listed" },
    { label: "Program", value: job.job_type ? PROGRAM_LABELS[job.job_type] : "Internship / Co-op" },
    { label: "Term", value: job.terms.length ? job.terms.map(termLabel).join(", ") : "Not stated" },
    { label: "Posted", value: postedAgo(job.posted_at) ?? "Unknown" },
    ...(job.seen_after_min != null
      ? [{ label: "Found by Trackr", value: `${formatSeenAfter(job.seen_after_min)} after it went live` }]
      : []),
    ...(job.last_seen_at ? [{ label: "Still open", value: `Checked ${postedAgo(job.last_seen_at)}` }] : []),
    ...(AUTOFILL_SOURCES.has(job.source) ? [{ label: "Autofill", value: "Supported by the extension" }] : []),
  ];
  const flags = eligibilityFlags(job);
  const actionsRef = useRef<HTMLDivElement>(null);
  // null until observed, so a page restored mid-scroll still gets the bar and a fresh one never flashes it.
  const [actionsVisible, setActionsVisible] = useState<boolean | null>(null);
  useEffect(() => {
    if (TitleTag !== "h1" || !actionsRef.current) return;
    const io = new IntersectionObserver(([e]) => setActionsVisible(e.isIntersecting));
    io.observe(actionsRef.current);
    return () => io.disconnect();
  }, [TitleTag]);
  const sticky = TitleTag === "h1" && actionsVisible === false;

  return (
    <article className="space-y-5">
      <header className="space-y-3 border-b border-slate-200 pb-5">
        <div className="flex items-center gap-3">
          <CompanyLogo name={job.company_name} domain={job.company_domain} className="h-11 w-11" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">
              {companySlug(job.company_name) ? (
                <Link href={`/companies/${companySlug(job.company_name)}`} className="hover:underline">
                  {job.company_name}
                </Link>
              ) : (
                job.company_name
              )}
              {job.company_size && COMPANY_SIZE[job.company_size] && (
                <span className="font-normal text-slate-600"> · {COMPANY_SIZE[job.company_size]}</span>
              )}
            </p>
            <p className="flex items-center gap-1 text-sm text-slate-600">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                {job.locations.join(" · ") || "Canada"}
                {job.work_model ? ` · ${job.work_model.toLowerCase()}` : ""}
              </span>
            </p>
          </div>
        </div>
        <TitleTag data-morph="job-title" className="font-display text-title text-slate-900">{job.role_title}</TitleTag>

        {(flags.length > 0 || job.is_repost) && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Eligibility">
            {flags.map((f) => (
              <li key={f} className="inline-flex items-center gap-1 text-sm font-medium text-rose-700">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden /> {f}
              </li>
            ))}
            {job.is_repost && (
              <li className="inline-flex items-center gap-1 text-sm font-medium text-slate-500">
                <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reposted
              </li>
            )}
          </ul>
        )}

        <SkillMatch job={job} signedIn={signedIn} />

        <div ref={actionsRef} className="flex flex-wrap items-center gap-2">
          {tracked ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-700">
              <Check className="h-4 w-4" aria-hidden /> In your tracker
            </span>
          ) : signedIn ? (
            <>
              <button
                type="button"
                disabled={tracking}
                onClick={() => onTrack("WISHLIST")}
                className="rounded-lg shadow-sm bg-surface px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                Save to wishlist
              </button>
              <button
                type="button"
                disabled={tracking}
                onClick={() => onTrack("APPLIED")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-60"
              >
                {tracking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
                I applied
              </button>
            </>
          ) : (
            <Link
              href={`/signup?next=${encodeURIComponent(signInToTrackPath(job.id))}`}
              className="rounded-lg shadow-sm bg-surface px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              Sign in to track this
            </Link>
          )}
          <a
            href={job.job_url}
            onClick={() => signedIn && logApplyClick(job)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg shadow-sm bg-surface px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            Apply on {job.company_name}&apos;s site <ExternalLink className="h-4 w-4" aria-hidden />
          </a>
        </div>
        {trackError && (
          <p role="alert" className="text-sm text-red-600">
            {trackError.includes("free_plan_limit") ? (
              <>
                The free plan tracks up to 50 active applications. Move finished ones to Rejected or Withdrawn on your{" "}
                <Link href="/board" className="underline">board</Link>, or <Link href="/pricing" className="underline">see Pro</Link>.
              </>
            ) : (
              trackError
            )}
          </p>
        )}
      </header>

      {/* Wrapping row, not a grid: a short last row stretches instead of leaving empty grey cells. */}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        {facts.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="text-xs text-slate-500">{f.label}</dt>
            <dd className={`mt-0.5 text-sm font-medium ${f.label === "Pay" && job.salary ? "text-emerald-700" : "text-slate-900"}`}>
              {f.value}
            </dd>
          </div>
        ))}
      </dl>

      {signedIn && <ApplyKit key={job.id} jobId={job.id} />}
      {signedIn && <JobAi jobId={job.id} />}

      <section aria-label="Job description" className="text-sm leading-relaxed text-slate-700">
        {isLoading ? (
          <p className="text-slate-500">Loading description…</p>
        ) : description ? (
          <ReactMarkdown
            components={{
              h1: (p) => <Section className="mb-2 mt-5 text-base font-semibold text-slate-900" {...p} />,
              h2: (p) => <Section className="mb-2 mt-5 text-base font-semibold text-slate-900" {...p} />,
              h3: (p) => <Sub className="mb-1.5 mt-4 font-semibold text-slate-900" {...p} />,
              h4: (p) => <Sub className="mb-1.5 mt-4 font-semibold text-slate-900" {...p} />,
              p: (p) => <p className="mb-3" {...p} />,
              ul: (p) => <ul className="mb-3 list-disc space-y-1 pl-5" {...p} />,
              ol: (p) => <ol className="mb-3 list-decimal space-y-1 pl-5" {...p} />,
              a: ({ href, children }) => (
                <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-slate-950 underline underline-offset-2">
                  {children}
                </a>
              ),
            }}
          >
            {description}
          </ReactMarkdown>
        ) : (
          <p className="text-slate-600">
            This listing doesn&apos;t include a description. See the full posting on the employer&apos;s site.
          </p>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
        <p>
          Found via {SOURCE_LABELS[job.source] ?? job.source}. Details can change; the employer&apos;s posting is
          the source of truth.{" "}
          <Link href={`/discover/${job.id}`} className="underline">
            Link to this job
          </Link>
        </p>
        {signedIn ? (
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
          >
            <Flag className="h-3.5 w-3.5" aria-hidden /> Report a problem
          </button>
        ) : (
          <Link
            href={`/login?next=${encodeURIComponent(pathname)}`}
            className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
          >
            <Flag className="h-3.5 w-3.5" aria-hidden /> Sign in to report a problem
          </Link>
        )}
      </div>
      {signedIn && <ReportDialog job={job} open={reportOpen} onClose={() => setReportOpen(false)} />}

      {/* Standalone page: once the header's buttons scroll away, a slim bar keeps Apply and Track in reach. */}
      {sticky && (
          <div
            role="region"
            aria-label="Quick actions"
            className={`rise-in glass fixed inset-x-3 z-30 mx-auto flex max-w-xl items-center gap-2 rounded-xl bg-surface/85 p-2 pl-4 shadow-xl ring-1 ring-slate-900/5 backdrop-blur-xl ${signedIn ? "bottom-24 md:bottom-6" : "bottom-4 md:bottom-6"}`}
          >
            <p className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">{job.role_title}</p>
            {signedIn && !tracked && (
              <button
                type="button"
                disabled={tracking}
                onClick={() => onTrack("WISHLIST")}
                className="shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                Save
              </button>
            )}
            <a
              href={job.job_url}
              onClick={() => signedIn && logApplyClick(job)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-sm font-medium text-slate-50 hover:bg-slate-800"
            >
              Apply <ExternalLink className="h-4 w-4" aria-hidden />
            </a>
          </div>
      )}
    </article>
  );
}
