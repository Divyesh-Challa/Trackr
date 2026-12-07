import Link from "next/link";
import { Flame, Trophy } from "lucide-react";
import type { createClient } from "@/lib/supabase/server";

type Sb = Awaited<ReturnType<typeof createClient>>;

/** The user's activity streak and this week's opt-in leaderboard. */
export default async function StreakCards({ supabase }: { supabase: Sb }) {
  const [{ data: streak }, { data: board }] = await Promise.all([supabase.rpc("my_streak").maybeSingle(), supabase.rpc("leaderboard_week")]);
  const s = streak ?? { current_days: 0, best_days: 0, active_today: false };
  const rows = board ?? [];
  const me = rows.find((r) => r.is_me);
  const top = rows.slice(0, 5);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section aria-labelledby="streak-heading" className="rounded-xl bg-surface p-4 shadow-sm">
        <h2 id="streak-heading" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Flame className="h-4 w-4 text-accent" aria-hidden /> Streak
        </h2>
        <p className="mt-2 text-3xl font-medium tabular-nums text-slate-950">
          {s.current_days} <span className="text-base font-normal text-slate-600">{s.current_days === 1 ? "day" : "days"}</span>
        </p>
        <p className="mt-1 text-[13px] text-slate-600">
          {s.active_today
            ? "Today counts. Come back tomorrow to keep it going."
            : s.current_days
              ? "Track a job, tailor your resume or practise an answer today to keep it."
              : "Track a job, tailor your resume or practise an answer to start one."}
          {s.best_days > s.current_days && ` Best: ${s.best_days} days.`}
        </p>
      </section>

      <section aria-labelledby="board-heading" className="rounded-xl bg-surface p-4 shadow-sm">
        <h2 id="board-heading" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Trophy className="h-4 w-4 text-accent" aria-hidden /> This week
        </h2>
        {top.length ? (
          <ol className="mt-2 space-y-1 text-sm">
            {top.map((r) => (
              <li key={r.handle} className={`flex items-center gap-3 rounded-md px-2 py-1 ${r.is_me ? "bg-slate-900/[0.05] font-medium" : ""}`}>
                <span className="w-5 tabular-nums text-slate-500">{r.rank}</span>
                <span className="min-w-0 flex-1 truncate text-slate-900">@{r.handle}</span>
                <span className="text-xs tabular-nums text-slate-600">{r.applied} applied · {r.answers} practised</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-[13px] text-slate-600">Nobody on the board yet this week.</p>
        )}
        {me && me.rank > 5 && <p className="mt-2 text-xs text-slate-600">You&apos;re #{me.rank} this week.</p>}
        {!me && (
          <p className="mt-2 text-xs text-slate-600">
            <Link href="/profile#leaderboard-heading" className="text-accent underline-offset-2 hover:underline">Pick a handle</Link> to join. Only your handle and counts show.
          </p>
        )}
      </section>
    </div>
  );
}
