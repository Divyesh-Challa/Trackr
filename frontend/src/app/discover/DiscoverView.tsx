"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowUpDown,
  Check,
  EyeOff,
  Loader2,
  RotateCcw,
  Search,
  X,
  SlidersHorizontal,
} from "lucide-react";
import { PulseLine } from "@/components/PulseLine";
import { morphFrom } from "@/lib/view-transition";
import { createApplication, hideJob, unhideJob, updateProfile } from "@/lib/api";
import { inviteIfFirstApplied } from "@/lib/tracker-hooks";
import {
  PAGE_SIZE,
  SORTS,
  feedSearchParams,
  upcomingTerms,
  type FeedFilters,
  type FeedPulse,
  type FeedTabCounts,
} from "@/lib/feed";
import type { DiscoveredJob } from "@/types";
import Dialog from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import { ScoutBar } from "./ScoutBar";
import { FeedSkeleton } from "./FeedSkeleton";
import { FeedTabs } from "./FeedTabs";
import { JobCard } from "./JobCard";
import { Menu } from "./FilterMenu";
import { buildActiveChips, buildFilterGroups } from "./FilterGroups";
import { SourcesFooter } from "./SourcesFooter";
import { JobDetail } from "./JobDetail";
import { trackInput } from "@/lib/track-input";

export default function DiscoverView({
  jobs,
  total,
  filters,
  techDefault = false,
  signedIn,
  trackedJobIds,
  pulse,
  tabCounts,
}: {
  jobs: DiscoveredJob[];
  total: number;
  filters: FeedFilters;
  /** The visitor's bare /discover opened on tech fields; show an All fields chip to lift it. */
  techDefault?: boolean;
  signedIn: boolean;
  trackedJobIds: string[];
  pulse: FeedPulse;
  tabCounts: FeedTabCounts | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState(filters.q);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const backRef = useRef<HTMLButtonElement>(null);
  const toolbarRef = useRef<HTMLElement>(null);
  const [toolbarHeight, setToolbarHeight] = useState(136);

  // The detail panel sticks just below the toolbar, which grows with active filter chips.
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setToolbarHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // On phones the detail is a full-screen sheet: Escape closes it, focus moves in, the page behind stops scrolling.
  useEffect(() => {
    if (!mobileDetailOpen || !window.matchMedia("(max-width: 1023px)").matches) return;
    backRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileDetailOpen(false);
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [mobileDetailOpen]);
  const [tracked, setTracked] = useState(() => new Set(trackedJobIds));
  // Cards hidden (or restored, in the Hidden view) since the server rendered this page.
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const terms = useMemo(() => upcomingTerms(), []);

  useEffect(() => setQuery(filters.q), [filters.q]);
  useEffect(() => setTracked(new Set(trackedJobIds)), [trackedJobIds]);
  useEffect(() => setRemoved(new Set()), [jobs]);

  // Every 5 minutes while the tab is visible, re-read the feed; roles that arrived since slide in once.
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [arrivals, setArrivals] = useState({ jobs, ids: new Set<string>() });
  if (arrivals.jobs !== jobs) {
    const before = new Set(arrivals.jobs.map((j) => j.id));
    setArrivals({ jobs, ids: autoRefresh ? new Set(jobs.filter((j) => !before.has(j.id)).map((j) => j.id)) : new Set() });
    setAutoRefresh(false);
  }
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setAutoRefresh(true);
      router.refresh();
    }, 5 * 60_000);
    return () => clearInterval(id);
  }, [router]);

  const visible = jobs.filter((j) => !removed.has(j.id));
  const selected = visible.find((j) => j.id === selectedId) ?? visible[0] ?? null;

  const apply = (change: Partial<FeedFilters>) => {
    const next = feedSearchParams({ ...filters, page: 1, ...change }).toString();
    startTransition(() => router.push(`/discover?${next || "all=1"}`, { scroll: false }));
    setSelectedId(null);
  };
  const toggle = (key: "provinces" | "terms" | "disciplines" | "workModels" | "jobTypes", value: string) => {
    const current: string[] = filters[key];
    apply({ [key]: current.includes(value) ? current.filter((v) => v !== value) : [...current, value] });
  };

  const trackMutation = useMutation({
    mutationFn: ({ job, status }: { job: DiscoveredJob; status: "WISHLIST" | "APPLIED" }) =>
      createApplication(trackInput(job, status)),
    onSuccess: (_data, { job, status }) => {
      setTracked((prev) => new Set(prev).add(job.id));
      if (status === "APPLIED") void inviteIfFirstApplied();
    },
    onError: (err: Error, { job }) => {
      if (err.message.includes("duplicate key")) setTracked((prev) => new Set(prev).add(job.id));
    },
  });

  const setRemovedFlag = (id: string, on: boolean) =>
    setRemoved((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  // Hide in the feed, restore in the Hidden view. The card leaves right away; a failure puts it back.
  const hideMutation = useMutation({
    mutationFn: ({ job, restore }: { job: DiscoveredJob; restore: boolean }) =>
      restore ? unhideJob(job.id) : hideJob(job.id),
    onMutate: ({ job }) => setRemovedFlag(job.id, true),
    onError: (err: Error, { job }) => {
      setRemovedFlag(job.id, false);
      toast(err.message, "error");
    },
    onSuccess: (_data, { job, restore }) => {
      // Drop cached Feed/Hidden pages so switching views shows the change.
      router.refresh();
      toast(restore ? "Back in your feed" : "Hidden from your feed", "success", {
        label: "Undo",
        run: () =>
          (restore ? hideJob(job.id) : unhideJob(job.id))
            .then(() => {
              setRemovedFlag(job.id, false);
              router.refresh();
            })
            .catch((e: Error) => toast(e.message, "error")),
      });
    },
  });

  const otherFilterCount =
    filters.provinces.length + Number(filters.cities.length > 0) + Number(filters.skills.length > 0) + filters.terms.length + filters.disciplines.length +
    filters.workModels.length + filters.jobTypes.length + Number(filters.smallCompanies) + Number(filters.bigTech) + Number(Boolean(filters.postedWithin)) +
    Number(Boolean(filters.minPay)) + Number(filters.eligibleOnly);
  const hasFilters = Boolean(filters.q) || otherFilterCount > 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filterGroups = buildFilterGroups(filters, terms, toggle, apply);

  const clearFilters = () =>
    apply({ q: "", provinces: [], cities: [], skills: [], terms: [], disciplines: [], workModels: [], jobTypes: [], smallCompanies: false, bigTech: false, postedWithin: null, minPay: null, eligibleOnly: false });

  const sort = SORTS.find((s) => s.code === filters.sort)!;

  const activeChips = buildActiveChips(filters, toggle, apply, setQuery);

  return (
    <div className="space-y-4">
      <header className="pt-1">
        <div className="space-y-1.5">
          <h1 className="font-display text-title text-slate-950">
            Internships, co-ops &amp; new grad roles in Canada
          </h1>
          <PulseLine pulse={pulse} />
        </div>
        {signedIn && <div className="mt-4"><ScoutBar /></div>}
      </header>

      <section
        ref={toolbarRef}
        aria-label="Search and filters"
        className="z-20 space-y-3 border-b border-slate-200 bg-surface/95 py-3 backdrop-blur lg:sticky lg:top-14"
      >
        {tabCounts && (
          <FeedTabs
            active={filters.hidden ? "hidden" : (filters.tracked ?? "foryou")}
            counts={tabCounts}
            onChange={(tab) => apply({ hidden: tab === "hidden", tracked: tab === "saved" || tab === "applied" ? tab : null })}
          />
        )}
        <div className="flex gap-2">
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              apply({ q: query.trim() });
            }}
            className="relative min-w-0 flex-1"
          >
            <label htmlFor="feed-search" className="sr-only">
              Search jobs
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              id="feed-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search roles or companies"
              className="w-full rounded-lg border border-slate-300 bg-surface py-2.5 pl-9 pr-3 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </form>
          
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden md:contents">
            {filterGroups.map((g) => (
              <Menu key={g.label} label={g.label} count={g.count}>
                {g.body}
              </Menu>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium md:hidden ${
 otherFilterCount > 0 ? "border-slate-950 bg-slate-950 text-slate-50" : "border-slate-200 bg-surface text-slate-700"
 }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
            Filters
            {otherFilterCount > 0 && <span className="rounded-full bg-slate-50/20 px-1.5 text-xs font-semibold leading-4">{otherFilterCount}</span>}
          </button>

          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-sm text-slate-600 sm:inline" aria-live="polite">
              {isPending ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Updating
                </span>
              ) : (
                `${total.toLocaleString()} ${filters.hidden ? "hidden" : (filters.tracked ?? "open")} role${total === 1 ? "" : "s"}`
              )}
            </span>
            <Menu label={sort.label} align="right" icon={<ArrowUpDown className="h-3.5 w-3.5" aria-hidden />}>
              {(close) => (
                <div className="flex w-72 max-w-full flex-col gap-1">
                  {SORTS.filter((s) => signedIn || s.code !== "match").map((s) => (
                    <button
                      key={s.code}
                      type="button"
                      aria-pressed={filters.sort === s.code}
                      onClick={() => {
                        apply({ sort: s.code });
                        close();
                      }}
                      className={`rounded-lg px-2.5 py-2 text-left ${
                        filters.sort === s.code ? "bg-slate-100" : "hover:bg-slate-50"
                      }`}
                    >
                      <span className={`flex items-center justify-between text-sm font-medium ${filters.sort === s.code ? "text-slate-950" : "text-slate-700"}`}>
                        {s.label}
                        {filters.sort === s.code && <Check className="h-4 w-4" aria-hidden />}
                      </span>
                      <span className="mt-0.5 block text-xs leading-snug text-slate-500">{s.hint}</span>
                    </button>
                  ))}
                </div>
              )}
            </Menu>
          </div>
        </div>

        {activeChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
            {techDefault && (
              <Link
                href="/discover?all=1"
                className="inline-flex items-center rounded-full border border-slate-300 bg-surface px-2.5 py-1 text-xs font-medium text-slate-950 transition hover:bg-slate-100"
              >
                All fields
              </Link>
            )}
            {activeChips.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={c.remove}
                aria-label={`Remove filter ${c.label}`}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-2.5 pr-1.5 text-xs font-medium text-slate-950 transition hover:bg-slate-200"
              >
                {c.label} <X className="h-3 w-3" aria-hidden />
              </button>
            ))}
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  clearFilters();
                }}
                className="ml-1 text-xs font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
              >
                Clear all
              </button>
            )}
            {hasFilters && signedIn && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await updateProfile({ feed_defaults: feedSearchParams({ ...filters, page: 1, hidden: false, tracked: null }).toString() || null });
                    toast("Saved. Your feed opens with these filters now, and the morning email follows their fields and terms.", "success");
                  } catch {
                    toast("Couldn't save your default feed. Try again.", "error");
                  }
                }}
                className="ml-1 text-xs font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
              >
                Make this my default
              </button>
            )}
          </div>
        )}
      </section>

      <Dialog open={sheetOpen} onClose={() => setSheetOpen(false)} title="Filters">
        <div className="divide-y divide-slate-100">
          {filterGroups.map((g) => (
            <section key={g.label} aria-label={g.label} className="py-4 first:pt-0">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{g.label}</h3>
              {g.body(() => {})}
            </section>
          ))}
        </div>
        <div className="sticky -bottom-4 -mx-5 -mb-4 mt-2 flex items-center justify-between gap-3 border-t border-slate-200 bg-surface px-5 py-3">
          <button
            type="button"
            onClick={() => {
              setQuery("");
              clearFilters();
            }}
            disabled={!hasFilters}
            className="text-sm font-medium text-slate-600 disabled:opacity-40"
          >
            Clear all
          </button>
          <button
            type="button"
            onClick={() => setSheetOpen(false)}
            className="min-h-10 rounded-lg bg-slate-950 px-4 text-sm font-medium text-slate-50"
          >
            {isPending ? "Updating…" : `Show ${total.toLocaleString()} role${total === 1 ? "" : "s"}`}
          </button>
        </div>
      </Dialog>

      <p className="text-sm text-slate-600 sm:hidden" aria-live="polite">
        {isPending ? "Updating…" : `${total.toLocaleString()} ${filters.hidden ? "hidden" : (filters.tracked ?? "open")} role${total === 1 ? "" : "s"}`}
        {filters.page > 1 ? ` · page ${filters.page} of ${pages}` : ""}
      </p>

      {signedIn && !filters.hidden && visible.length > 0 && visible.every((j) => j.match_percent == null) && (
        <p className="rounded-xl border border-dashed border-slate-300 bg-surface px-4 py-2.5 text-sm text-slate-600">
          Want skill match scores and a feed ranked for you? Add a skills line to your{" "}
          <Link href="/resume" className="font-medium text-slate-950 underline-offset-2 hover:underline">resume</Link> and set target roles and provinces in your{" "}
          <Link href="/settings/account" className="font-medium text-slate-950 underline-offset-2 hover:underline">settings</Link>.
        </p>
      )}

      <div className={`grid grid-cols-1 items-start gap-4 lg:grid-cols-12`}>
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl bg-surface shadow-sm lg:col-span-5" aria-label="Job results">
          {isPending && <FeedSkeleton />}
          {!isPending && visible.length === 0 && (
            <li className="p-8 text-center text-sm text-slate-600">
              {filters.hidden
                ? "Nothing hidden. Roles you hide wait here in case you want them back."
                : filters.tracked
                  ? `Nothing ${filters.tracked === "saved" ? "saved" : "applied"} yet${filters.q || otherFilterCount ? " that matches these filters" : ""}.`
                  : "No open roles match these filters. Clear one to see more."}
            </li>
          )}
          {(isPending ? [] : visible).map((job) => (
              <li key={job.id} className={`group relative ${arrivals.ids.has(job.id) ? "rise-in" : ""}`}>
                <JobCard
                  job={job}
                  selected={selected?.id === job.id}
                  tracked={tracked.has(job.id)}
                  signedIn={signedIn}
                  onTrack={() => trackMutation.mutate({ job, status: "WISHLIST" })}
                  onSelect={(e) => {
                    const show = () => {
                      setSelectedId(job.id);
                      setMobileDetailOpen(true);
                    };
                    // The row's title glides into the job panel; reselecting the open row just shows it.
                    if (selected?.id === job.id) show();
                    else morphFrom(e.currentTarget.querySelector("h2"), "job-title", show);
                  }}
                />
                {signedIn && !filters.tracked && (
                  <button
                    type="button"
                    onClick={() => hideMutation.mutate({ job, restore: filters.hidden })}
                    aria-label={filters.hidden ? `Restore ${job.role_title} at ${job.company_name}` : `Hide ${job.role_title} at ${job.company_name}`}
                    title={filters.hidden ? "Restore to feed" : "Hide this job"}
                    className="absolute bottom-2.5 right-3 rounded-lg p-1.5 text-slate-500 opacity-100 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    {filters.hidden ? <RotateCcw className="h-4 w-4" aria-hidden /> : <EyeOff className="h-4 w-4" aria-hidden />}
                  </button>
                )}
              </li>
          ))}

          {pages > 1 && (
            <li className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={filters.page <= 1}
                onClick={() => apply({ page: filters.page - 1 })}
                className="rounded-lg shadow-sm bg-surface px-3.5 py-2 text-sm disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-sm text-slate-500">
                Page {filters.page} of {pages}
              </span>
              <button
                type="button"
                disabled={filters.page >= pages}
                onClick={() => apply({ page: filters.page + 1 })}
                className="rounded-lg shadow-sm bg-surface px-3.5 py-2 text-sm disabled:opacity-40"
              >
                Next
              </button>
            </li>
          )}
        </ul>

        {selected && (
          <div
            role={mobileDetailOpen ? "dialog" : undefined}
            aria-modal={mobileDetailOpen || undefined}
            aria-label={mobileDetailOpen ? `${selected.role_title} at ${selected.company_name}` : undefined}
            style={{ "--sticky-top": `${toolbarHeight + 72}px` } as React.CSSProperties}
            className={`lg:col-span-7 lg:sticky lg:top-[var(--sticky-top)] lg:block ${
              mobileDetailOpen ? "fixed inset-0 z-50 overflow-y-auto bg-surface p-4" : "hidden"
            } lg:inset-auto lg:z-auto lg:max-h-[calc(100vh-var(--sticky-top)-1rem)] lg:overflow-y-auto lg:rounded-xl lg:shadow-sm lg:p-6`}
          >
            <button
              ref={backRef}
              type="button"
              onClick={() => setMobileDetailOpen(false)}
              className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-slate-600 lg:hidden"
            >
              <X className="h-4 w-4" aria-hidden /> Back to results
            </button>
            <JobDetail
              key={selected.id}
              job={selected}
              signedIn={signedIn}
              tracked={tracked.has(selected.id)}
              tracking={trackMutation.isPending}
              trackError={
                trackMutation.isError && trackMutation.variables?.job.id === selected.id &&
                !trackMutation.error.message.includes("duplicate key")
                  ? trackMutation.error.message
                  : null
              }
              onTrack={(status) => trackMutation.mutate({ job: selected, status })}
            />
          </div>
        )}
      </div>

      <SourcesFooter />
    </div>
  );
}
