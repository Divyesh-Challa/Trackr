import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, BellRing, CalendarClock, FileText, MailQuestion, Plug, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { listHomeApplications } from "@/lib/data/applications";
import { countApiTokens, countSurveyAnswers, countSurveyDismissals, countPushSubscriptions, countResumeBullets, heardPromptDue } from "@/lib/data/home";
import HeardFromPrompt from "./HeardFromPrompt";
import { countJobsSince, latestArrivals } from "@/lib/data/jobs";
import { profileFullName } from "@/lib/data/profiles";
import { parseFeedParams, queryFeed, SEEN_COOKIE } from "@/lib/feed";
import { discordInviteUrl } from "@/lib/discord";
import { surveyDue } from "@/lib/survey";
import SurveyPrompt from "@/components/SurveyPrompt";
import { nextMoves, type Move } from "@/lib/next-moves";
import { JobRows } from "@/components/JobRows";
import { CompanyLogo } from "@/components/CompanyLogo";
import { MatchPill } from "@/components/MatchBadge";
import TrialNotice from "../board/TrialNotice";
import UpgradedInvite from "./UpgradedInvite";

export const metadata: Metadata = { title: "Home | Trackr" };

const HOUR = 3_600_000;
const h2 = "text-sm font-semibold text-slate-900";
const row = "flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent";

function timeAgo(iso: string) {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  return mins < 1 ? "just now" : mins < 60 ? `${mins} min ago` : mins < 1440 ? `${Math.floor(mins / 60)}h ago` : `${Math.floor(mins / 1440)}d ago`;
}

const MOVE_ICON: Record<string, typeof Search> = { resume: FileText, save: Search, alerts: BellRing, autofill: Plug };
const moveIcon = (m: Move) => (m.id.startsWith("due-") ? CalendarClock : m.id.startsWith("quiet-") ? MailQuestion : MOVE_ICON[m.id] ?? ArrowRight);

/** The signed-in hub: one list of what needs the user today, most urgent first. */
export default async function HomePage({ searchParams }: { searchParams: Promise<{ upgraded?: string }> }) {
  const { upgraded } = await searchParams;
  const supabase = await createClient();
  const seenCookie = (await cookies()).get(SEEN_COOKIE)?.value ?? null;
  const now = Date.now();
  // New since the user last opened the feed, or the last hour when we don't know.
  const lastVisit = seenCookie && !Number.isNaN(Date.parse(seenCookie)) ? new Date(seenCookie).toISOString() : null;
  const since = lastVisit ?? new Date(now - HOUR).toISOString();

  const authed = supabase.auth.getUser();

  const [
    { data: profile }, { data: apps }, { count: freshCount }, { data: arrivals },
    { count: bullets }, { count: pushes }, { count: tokens },
    { count: surveyAnswers }, { count: surveyDismissals }, { data: auth },
    { jobs }, askHeard,
  ] = await Promise.all([
    profileFullName(supabase),
    listHomeApplications(supabase),
    countJobsSince(supabase, since),
    latestArrivals(supabase, since),
    countResumeBullets(supabase),
    countPushSubscriptions(supabase),
    countApiTokens(supabase),
    countSurveyAnswers(supabase),
    countSurveyDismissals(supabase),
    authed,
    queryFeed(supabase, parseFeedParams({})),
    authed.then(({ data }) => (data.user ? heardPromptDue(supabase, data.user.id) : false)),
  ]);

  const rows = apps ?? [];
  const firstName = profile?.full_name?.trim().split(/\s+/)[0];
  const tracked = new Set(rows.map((a) => a.job_id));
  const fresh = (arrivals ?? []).filter((j) => !tracked.has(j.id));
  const moves = nextMoves(
    { apps: rows, hasResume: (bullets ?? 0) > 0, alertsOn: (pushes ?? 0) > 0, hasToken: (tokens ?? 0) > 0 },
    4,
  );
  const freshIds = new Set(fresh.map((j) => j.id));
  const picks = jobs.filter((j) => !tracked.has(j.id) && !freshIds.has(j.id)).slice(0, 3);
  const discordUrl = discordInviteUrl();
  const needs = fresh.length + moves.length;
  const showSurvey = surveyDue(auth.user?.created_at, now, (surveyAnswers ?? 0) > 0, (surveyDismissals ?? 0) > 0);

  return (
    <div className="space-y-6">
      <TrialNotice />
      {showSurvey && auth.user && <SurveyPrompt userId={auth.user.id} />}
      {upgraded === "1" && <UpgradedInvite />}
      {askHeard && <HeardFromPrompt />}
      <header className="space-y-1">
        <h1 className="font-display text-title text-slate-950">
          {firstName ? `Welcome back, ${firstName}` : "Welcome back"}
        </h1>
        <p className="text-sm text-slate-600">
          {needs ? `${needs} ${needs === 1 ? "thing needs" : "things need"} you today.` : "Nothing needs you right now."}
        </p>
      </header>

      <div className="grid gap-8">
        <div className="min-w-0 space-y-8">
          <section aria-labelledby="needs-you" className="overflow-hidden rounded-xl bg-surface shadow-sm">
            <h2 id="needs-you" className="sr-only">Needs you today</h2>
            {needs ? (
              <ol className="divide-y divide-slate-100">
                {fresh.map((j) => (
                  <li key={j.id}>
                    <Link href={`/discover/${j.id}`} className={row}>
                      <CompanyLogo name={j.company_name ?? ""} domain={j.company_domain} className="h-9 w-9" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-950">{j.title}</span>
                        <span className="block truncate text-sm text-slate-600">
                          {j.company_name}
                          <span className="font-medium text-accent"> · New {j.first_seen_at ? timeAgo(j.first_seen_at) : ""}</span>
                        </span>
                      </span>
                      {j.match_percent != null && <MatchPill percent={j.match_percent} />}
                    </Link>
                  </li>
                ))}
                {moves.map((m) => {
                  const Icon = moveIcon(m);
                  return (
                    <li key={m.id}>
                      <Link href={m.href} className={row}>
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700">
                          <Icon className="h-4 w-4" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-slate-950">{m.title}</span>
                          <span className="block text-sm text-slate-600">{m.why}</span>
                        </span>
                        <span className="hidden shrink-0 items-center gap-1 text-sm font-medium text-slate-950 sm:inline-flex">
                          {m.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="px-4 py-6 text-sm text-slate-600">You&apos;re caught up. New roles will show here as they land.</p>
            )}
            {(freshCount ?? 0) > fresh.length && (
              <Link href="/discover" className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-950">
                <span>
                  <span className="font-mono tabular-nums text-slate-950">{(freshCount ?? 0).toLocaleString()}</span> new {lastVisit ? "since you last opened the feed" : "in the last hour"}
                </span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            )}
          </section>

          {picks.length > 0 && (
            <section aria-labelledby="top-matches" className="space-y-2">
              <div className="flex items-baseline justify-between">
                <h2 id="top-matches" className={h2}>Top matches for you</h2>
                <Link href="/discover" className="inline-flex items-center gap-1 text-sm font-medium text-slate-950 underline-offset-2 hover:underline">
                  All jobs <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
              <JobRows jobs={picks} tailor />
            </section>
          )}

          {discordUrl && (
            <p className="text-sm text-slate-600">
              New roles are posted as they land.{" "}
              <a href={discordUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-slate-950 underline-offset-2 hover:underline">
                Join the Discord
              </a>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
