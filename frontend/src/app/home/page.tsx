import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, BellRing, CalendarClock, FileText, Flame, MailQuestion, Plug, Search, Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { listHomeApplications } from "@/lib/data/applications";
import { aiUsageSince, countApiTokens, countPushSubscriptions, countResumeBullets, leaderboardWeek, myStreak } from "@/lib/data/home";
import { countJobsSince, latestArrivals } from "@/lib/data/jobs";
import { answeredQuestionIds, practiceAnswerTimes, questionPrompts } from "@/lib/data/practice";
import { profileFullName } from "@/lib/data/profiles";
import { parseFeedParams, queryFeed, SEEN_COOKIE } from "@/lib/feed";
import { nextMoves, weekDots, type Move } from "@/lib/next-moves";
import { JobRows } from "@/components/JobRows";
import { CompanyLogo } from "@/components/CompanyLogo";
import { MatchPill } from "@/components/MatchBadge";
import TrialNotice from "../board/TrialNotice";

export const metadata: Metadata = { title: "Home | Trackr" };

const DAY = 86_400_000;
const HOUR = 3_600_000;
const quiet = "space-y-2 border-t border-slate-200 pt-4";
const h2 = "text-sm font-semibold text-slate-900";
const row = "flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent";

function timeAgo(iso: string) {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  return mins < 1 ? "just now" : mins < 60 ? `${mins} min ago` : mins < 1440 ? `${Math.floor(mins / 60)}h ago` : `${Math.floor(mins / 1440)}d ago`;
}

const MOVE_ICON: Record<string, typeof Search> = { resume: FileText, save: Search, alerts: BellRing, autofill: Plug };
const moveIcon = (m: Move) => (m.id.startsWith("due-") ? CalendarClock : m.id.startsWith("quiet-") ? MailQuestion : MOVE_ICON[m.id] ?? ArrowRight);

/** The signed-in hub: one list of what needs the user today, most urgent first; streak and practice sit quietly beside it. */
export default async function HomePage() {
  const supabase = await createClient();
  const seenCookie = (await cookies()).get(SEEN_COOKIE)?.value ?? null;
  const now = Date.now();
  // New since the user last opened the feed, or the last hour when we don't know.
  const lastVisit = seenCookie && !Number.isNaN(Date.parse(seenCookie)) ? new Date(seenCookie).toISOString() : null;
  const since = lastVisit ?? new Date(now - HOUR).toISOString();
  const eightAgo = new Date(now - 8 * DAY).toISOString();

  const [
    { data: profile }, { data: apps }, { count: freshCount }, { data: arrivals },
    { count: bullets }, { data: recentAnswers }, { count: pushes }, { count: tokens },
    { data: streak }, { data: usage }, { data: questions }, { data: answered }, { jobs }, { data: board },
  ] = await Promise.all([
    profileFullName(supabase),
    listHomeApplications(supabase),
    countJobsSince(supabase, since),
    latestArrivals(supabase, since),
    countResumeBullets(supabase),
    practiceAnswerTimes(supabase, eightAgo),
    countPushSubscriptions(supabase),
    countApiTokens(supabase),
    myStreak(supabase),
    aiUsageSince(supabase, eightAgo),
    questionPrompts(supabase),
    answeredQuestionIds(supabase),
    queryFeed(supabase, parseFeedParams({})),
    leaderboardWeek(supabase),
  ]);

  const rows = apps ?? [];
  const boardRows = board ?? [];
  const me = boardRows.find((r) => r.is_me);
  const top = boardRows.slice(0, 5);
  const firstName = profile?.full_name?.trim().split(/\s+/)[0];
  const tracked = new Set(rows.map((a) => a.job_id));
  const fresh = (arrivals ?? []).filter((j) => !tracked.has(j.id));
  const moves = nextMoves(
    { apps: rows, hasResume: (bullets ?? 0) > 0, alertsOn: (pushes ?? 0) > 0, hasToken: (tokens ?? 0) > 0 },
    4,
  );
  const freshIds = new Set(fresh.map((j) => j.id));
  const picks = jobs.filter((j) => !tracked.has(j.id) && !freshIds.has(j.id)).slice(0, 3);
  const needs = fresh.length + moves.length;

  const dots = weekDots([
    ...rows.flatMap((a) => [a.created_at, a.applied_at].filter((d): d is string => !!d)),
    ...(recentAnswers ?? []).map((a) => a.created_at),
    ...(usage ?? []).map((u) => u.created_at),
  ]);
  const s = streak ?? { current_days: 0, best_days: 0, active_today: false };

  const answeredIds = new Set((answered ?? []).map((a) => a.question_id));
  const open = (questions ?? []).filter((q) => !answeredIds.has(q.id));
  const question = open.length ? open[Math.floor(now / DAY) % open.length] : null;

  return (
    <div className="space-y-6">
      <TrialNotice />
      <header className="space-y-1">
        <h1 className="font-display text-title text-slate-950">
          {firstName ? `Welcome back, ${firstName}` : "Welcome back"}
        </h1>
        <p className="text-sm text-slate-600">
          {needs ? `${needs} ${needs === 1 ? "thing needs" : "things need"} you today.` : "Nothing needs you right now."}
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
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
        </div>

        <aside aria-label="Your week" className="min-w-0 space-y-6">
          <section aria-labelledby="streak-heading" className={quiet}>
            <h2 id="streak-heading" className={`${h2} flex items-center gap-2`}><Flame className="h-4 w-4 text-slate-500" aria-hidden /> Streak</h2>
            <p className="mt-2 font-mono text-title font-medium tabular-nums text-slate-950">
              {s.current_days} <span className="font-sans text-base font-normal text-slate-600">{s.current_days === 1 ? "day" : "days"}</span>
            </p>
            <ul className="mt-3 flex gap-1.5" aria-label="Last 7 days">
              {dots.map((d) => (
                <li key={d.day} title={d.day} className={`h-3 w-3 rounded-full ${d.active ? "bg-accent" : "bg-slate-200"}`}>
                  <span className="sr-only">{d.day}: {d.active ? "active" : "no activity"}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-slate-600">
              {s.active_today ? "Today counts." : "Track a job or practise an answer today to keep it."}
              {s.best_days > s.current_days && ` Best: ${s.best_days} days.`}
            </p>
          </section>

          <section aria-labelledby="board-heading" className={quiet}>
            <h2 id="board-heading" className={`${h2} flex items-center gap-2`}><Trophy className="h-4 w-4 text-slate-500" aria-hidden /> This week</h2>
            {top.length ? (
              <ol className="mt-2 space-y-1 text-sm">
                {top.map((r) => (
                  <li key={r.handle} className={`flex items-center gap-3 rounded-lg px-2 py-1 ${r.is_me ? "bg-slate-900/[0.05] font-medium" : ""}`}>
                    <span className="w-5 font-mono tabular-nums text-slate-500">{r.rank}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-900">@{r.handle}</span>
                    <span className="font-mono text-xs tabular-nums text-slate-600">{r.applied} applied · {r.answers} practised</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-sm text-slate-600">Nobody on the board yet this week.</p>
            )}
            {me && me.rank > 5 && <p className="mt-2 text-xs text-slate-600">You&apos;re #{me.rank} this week.</p>}
            {!me && (
              <p className="mt-2 text-xs text-slate-600">
                <Link href="/settings/leaderboard" className="text-slate-950 underline-offset-2 hover:underline">Pick a handle</Link> to join. Only your handle and counts show.
              </p>
            )}
          </section>

          {question && (
            <section aria-labelledby="practice-q" className={quiet}>
              <h2 id="practice-q" className={h2}>Practice question</h2>
              <p className="mt-2 text-xs font-medium uppercase tracking-wide text-slate-500">{question.category}</p>
              <p className="mt-1 text-sm text-slate-900">{question.prompt}</p>
              <Link href="/practice" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-slate-950 underline-offset-2 hover:underline">
                Answer it <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </section>
          )}

        </aside>
      </div>
    </div>
  );
}
