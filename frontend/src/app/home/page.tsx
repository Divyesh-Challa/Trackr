import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, Flame, Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { feedPulse, parseFeedParams, queryFeed, SEEN_COOKIE } from "@/lib/feed";
import { hourlyCounts, nextMoves, weekDots } from "@/lib/next-moves";
import { formatSeenAfter } from "@/lib/speed";
import { PulseLine } from "@/components/PulseLine";
import { JobRows } from "@/components/JobRows";
import { CompanyLogo } from "@/components/CompanyLogo";
import { MatchPill } from "@/components/MatchBadge";
import { STAGES } from "@/components/shell/nav";
import { monthSlug } from "@/lib/reports";
import TrialNotice from "../board/TrialNotice";

export const metadata: Metadata = { title: "Home | Trackr" };

const DAY = 86_400_000;
const card = "rounded-xl bg-surface p-4 shadow-sm sm:p-5";
const h2 = "text-sm font-semibold text-slate-900";

function timeAgo(iso: string) {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  return mins < 60 ? `${mins} min ago` : `${Math.floor(mins / 60)}h ago`;
}

/** The signed-in hub: what's live, what to do next, and where the user is in the loop. */
export default async function HomePage() {
  const supabase = await createClient();
  const seenAt = (await cookies()).get(SEEN_COOKIE)?.value ?? null;
  const now = Date.now();
  const dayAgo = new Date(now - DAY).toISOString();
  const weekAgo = new Date(now - 7 * DAY).toISOString();
  const eightAgo = new Date(now - 8 * DAY).toISOString();
  const head = { count: "exact", head: true } as const;

  const [
    { data: profile }, { data: apps }, pulse, { data: seen }, { data: arrivals },
    { count: bullets }, { data: recentAnswers }, { count: pushes }, { count: tokens },
    { data: streak }, { data: usage }, { data: questions }, { data: answered }, { data: report }, { jobs }, { data: board },
  ] = await Promise.all([
    supabase.from("profiles").select("full_name").maybeSingle(),
    supabase.from("applications").select("id, job_id, company_name, role_title, status, deadline_at, applied_at, created_at"),
    feedPulse(supabase, seenAt),
    supabase.from("jobs").select("first_seen_at").eq("is_active", true).gt("first_seen_at", dayAgo),
    supabase.from("job_feed").select("id, title, company_name, company_domain, first_seen_at, match_percent").eq("is_active", true).order("first_seen_at", { ascending: false }).limit(3),
    supabase.from("resume_bullets").select("id", head),
    supabase.from("practice_answers").select("created_at").gt("created_at", eightAgo),
    supabase.from("push_subscriptions").select("id", head),
    supabase.from("api_tokens").select("id", head),
    supabase.rpc("my_streak").maybeSingle(),
    supabase.from("ai_usage").select("created_at").gt("created_at", eightAgo),
    supabase.from("practice_questions").select("id, prompt, category").order("id"),
    supabase.from("practice_answers").select("question_id"),
    supabase.from("monthly_reports").select("month").order("month", { ascending: false }).limit(1).maybeSingle(),
    queryFeed(supabase, parseFeedParams({})),
    supabase.rpc("leaderboard_week"),
  ]);

  const rows = apps ?? [];
  const boardRows = board ?? [];
  const me = boardRows.find((r) => r.is_me);
  const top = boardRows.slice(0, 5);
  const firstName = profile?.full_name?.trim().split(/\s+/)[0];
  const bars = hourlyCounts((seen ?? []).map((r) => r.first_seen_at));
  const total = bars.reduce((a, b) => a + b, 0);
  const max = Math.max(...bars, 1);
  const moves = nextMoves({
    apps: rows,
    hasResume: (bullets ?? 0) > 0,
    practisedThisWeek: (recentAnswers ?? []).some((a) => a.created_at > weekAgo),
    alertsOn: (pushes ?? 0) > 0,
    hasToken: (tokens ?? 0) > 0,
  });

  const tracked = new Set(rows.map((a) => a.job_id));
  const picks = jobs.filter((j) => !tracked.has(j.id)).slice(0, 3);

  const dots = weekDots([
    ...rows.flatMap((a) => [a.created_at, a.applied_at].filter((d): d is string => !!d)),
    ...(recentAnswers ?? []).map((a) => a.created_at),
    ...(usage ?? []).map((u) => u.created_at),
  ]);
  const s = streak ?? { current_days: 0, best_days: 0, active_today: false };

  const answeredIds = new Set((answered ?? []).map((a) => a.question_id));
  const open = (questions ?? []).filter((q) => !answeredIds.has(q.id));
  const question = open.length ? open[Math.floor(now / DAY) % open.length] : null;

  const step = (id: string) => STAGES.find((x) => x.id === id)!;
  const loop = [
    { stage: step("find"), count: pulse.newToday, hint: "new roles today" },
    { stage: step("prep"), count: bullets ?? 0, hint: "résumé bullets" },
    { stage: step("apply"), count: rows.filter((a) => a.status === "wishlist").length, hint: "saved to apply" },
    { stage: step("track"), count: rows.filter((a) => ["applied", "oa", "interviewing", "offer"].includes(a.status)).length, hint: "in play" },
  ];

  return (
    <div className="space-y-6">
      <TrialNotice />
      <header className="space-y-1">
        <h1 className="text-2xl font-medium tracking-tight text-slate-950">
          {firstName ? `Welcome back, ${firstName}` : "Welcome back"}
        </h1>
        <PulseLine pulse={pulse} />
      </header>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="min-w-0 space-y-4">
          <section aria-labelledby="live-today" className={card}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="live-today" className={h2}>Live today</h2>
              <p className="font-mono text-xs tabular-nums text-slate-600">{total.toLocaleString()} roles in the last 24 hours</p>
            </div>
            <div className="mt-4 flex h-24 items-end gap-[3px]" role="img" aria-label={`${total} roles first seen in the last 24 hours, by hour`}>
              {bars.map((n, i) => (
                <div key={i} className="flex-1 rounded-sm bg-accent" style={{ height: `${Math.max(n ? 4 : 1, (n / max) * 100)}%`, opacity: n ? 1 : 0.2 }} />
              ))}
            </div>
            <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-500" aria-hidden><span>24h ago</span><span>now</span></div>
            {pulse.speedMedianMin != null && pulse.speedSamples >= 20 && (
              <p className="mt-3 text-[13px] text-slate-600">
                Median <span className="font-mono font-medium tabular-nums text-slate-900">{formatSeenAfter(pulse.speedMedianMin)}</span> from posting to your feed.
              </p>
            )}
            {(arrivals ?? []).length > 0 && (
              <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                {(arrivals ?? []).map((j) => (
                  <li key={j.id}>
                    <Link href={`/discover/${j.id}`} className="flex items-center gap-3 py-2.5 transition hover:bg-slate-50">
                      <CompanyLogo name={j.company_name ?? ""} domain={j.company_domain} className="h-8 w-8" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-900">{j.title}</span>
                        <span className="block truncate text-[13px] text-slate-600">{j.company_name}</span>
                      </span>
                      {j.match_percent != null && <MatchPill percent={j.match_percent} />}
                      <span className="hidden shrink-0 font-mono text-xs tabular-nums text-slate-500 sm:block">{j.first_seen_at ? timeAgo(j.first_seen_at) : ""}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="next-moves" className={card}>
            <h2 id="next-moves" className={h2}>Next moves</h2>
            {moves.length ? (
              <ol className="mt-3 divide-y divide-slate-100">
                {moves.map((m, i) => (
                  <li key={m.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900/[0.06] font-mono text-xs tabular-nums text-slate-700">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-900">{m.title}</span>
                      <span className="block text-[13px] text-slate-600">{m.why}</span>
                    </span>
                    <Link href={m.href} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-[13px] font-medium text-white transition hover:opacity-90">
                      {m.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-[13px] text-slate-600">You&apos;re all caught up. Check back when new roles land.</p>
            )}
          </section>

          {picks.length > 0 && (
            <section aria-labelledby="top-matches" className="space-y-2">
              <div className="flex items-baseline justify-between">
                <h2 id="top-matches" className={h2}>Top matches for you</h2>
                <Link href="/discover" className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
                  All jobs <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
              <JobRows jobs={picks} tailor />
            </section>
          )}
        </div>

        <div className="min-w-0 space-y-4">
          <section aria-labelledby="your-loop" className={card}>
            <h2 id="your-loop" className={h2}>Your loop</h2>
            <ol className="mt-3 space-y-1">
              {loop.map(({ stage, count, hint }) => (
                <li key={stage.id}>
                  <Link href={stage.tools[0].href} className="flex items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-slate-900/[0.04]">
                    <stage.icon className="h-4 w-4 shrink-0 text-accent" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-900">{stage.label}</span>
                      <span className="block text-xs text-slate-500">{hint}</span>
                    </span>
                    <span className="font-mono text-lg font-medium tabular-nums text-slate-900">{count.toLocaleString()}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="streak-heading" className={card}>
            <h2 id="streak-heading" className={`${h2} flex items-center gap-2`}><Flame className="h-4 w-4 text-accent" aria-hidden /> Streak</h2>
            <p className="mt-2 font-mono text-3xl font-medium tabular-nums text-slate-950">
              {s.current_days} <span className="font-sans text-base font-normal text-slate-600">{s.current_days === 1 ? "day" : "days"}</span>
            </p>
            <ul className="mt-3 flex gap-1.5" aria-label="Last 7 days">
              {dots.map((d) => (
                <li key={d.day} title={d.day} className={`h-3 w-3 rounded-full ${d.active ? "bg-accent" : "bg-slate-200"}`}>
                  <span className="sr-only">{d.day}: {d.active ? "active" : "no activity"}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[13px] text-slate-600">
              {s.active_today ? "Today counts." : "Track a job or practise an answer today to keep it."}
              {s.best_days > s.current_days && ` Best: ${s.best_days} days.`}
            </p>
          </section>

          <section aria-labelledby="board-heading" className={card}>
            <h2 id="board-heading" className={`${h2} flex items-center gap-2`}><Trophy className="h-4 w-4 text-accent" aria-hidden /> This week</h2>
            {top.length ? (
              <ol className="mt-2 space-y-1 text-sm">
                {top.map((r) => (
                  <li key={r.handle} className={`flex items-center gap-3 rounded-md px-2 py-1 ${r.is_me ? "bg-slate-900/[0.05] font-medium" : ""}`}>
                    <span className="w-5 font-mono tabular-nums text-slate-500">{r.rank}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-900">@{r.handle}</span>
                    <span className="font-mono text-xs tabular-nums text-slate-600">{r.applied} applied · {r.answers} practised</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-[13px] text-slate-600">Nobody on the board yet this week.</p>
            )}
            {me && me.rank > 5 && <p className="mt-2 text-xs text-slate-600">You&apos;re #{me.rank} this week.</p>}
            {!me && (
              <p className="mt-2 text-xs text-slate-600">
                <Link href="/profile#leaderboard-heading" className="text-accent hover:underline">Pick a handle</Link> to join. Only your handle and counts show.
              </p>
            )}
          </section>

          {question && (
            <section aria-labelledby="practice-q" className={card}>
              <h2 id="practice-q" className={h2}>Practice question</h2>
              <p className="mt-2 text-xs font-medium uppercase tracking-wide text-slate-500">{question.category}</p>
              <p className="mt-1 text-sm text-slate-900">{question.prompt}</p>
              <Link href="/practice" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
                Answer it <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </section>
          )}

          <nav aria-label="More" className={`${card} flex flex-col gap-2 text-sm`}>
            {report && <Link href={`/blog/reports/${monthSlug(report.month)}`} className="text-accent hover:underline">Latest monthly report</Link>}
            <Link href="/profile#referral-heading" className="text-accent hover:underline">Invite a friend</Link>
            <Link href="/blog" className="text-accent hover:underline">Guides</Link>
          </nav>
        </div>
      </div>
    </div>
  );
}
