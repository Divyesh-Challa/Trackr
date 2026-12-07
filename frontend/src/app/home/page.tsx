import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, Compass, FileText, ListChecks, MessagesSquare, type LucideIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { feedPulse, SEEN_COOKIE } from "@/lib/feed";
import { PulseLine } from "@/components/PulseLine";
import TrialNotice from "../board/TrialNotice";
import Today from "./Today";
import ScoutCard from "./ScoutCard";
import StreakCards from "./StreakCards";

export const metadata: Metadata = { title: "Home | Trackr" };

const WEEK = 7 * 86_400_000;

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <Link href="/board" className="lift rounded-xl bg-surface p-4 shadow-sm">
      <p className="text-[13px] text-slate-600">{label}</p>
      <p className="mt-1 text-2xl font-medium tabular-nums text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </Link>
  );
}

function Action({ href, icon: Icon, title, body }: { href: string; icon: LucideIcon; title: string; body: string }) {
  return (
    <Link href={href} className="group flex items-start gap-3 rounded-xl px-3 py-2.5 transition hover:bg-slate-900/[0.04]">
      <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-slate-900">{title}</span>
        <span className="block text-[13px] text-slate-600">{body}</span>
      </span>
      <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

/** The signed-in landing: how the search is going, what's new, and what needs doing next. */
export default async function HomePage() {
  const supabase = await createClient();
  const seenAt = (await cookies()).get(SEEN_COOKIE)?.value ?? null;
  const [{ data: profile }, { data: apps }, pulse] = await Promise.all([
    supabase.from("profiles").select("full_name").maybeSingle(),
    supabase.from("applications").select("status, applied_at"),
    feedPulse(supabase, seenAt),
  ]);

  const rows = apps ?? [];
  const weekAgo = Date.now() - WEEK;
  const applied = rows.filter((a) => a.status !== "wishlist");
  const appliedWeek = applied.filter((a) => a.applied_at && new Date(a.applied_at).getTime() >= weekAgo).length;
  const firstName = profile?.full_name?.trim().split(/\s+/)[0];

  return (
    <div className="space-y-6">
      <TrialNotice />
      <header className="space-y-1">
        <h1 className="text-2xl font-medium tracking-tight text-slate-950">
          {firstName ? `Welcome back, ${firstName}` : "Welcome back"}
        </h1>
        <PulseLine pulse={pulse} />
      </header>

      <section aria-label="Your search so far" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Tracked" value={rows.length} />
        <Stat label="Applied" value={applied.length} hint={appliedWeek ? `${appliedWeek} this week` : undefined} />
        <Stat label="Interviewing" value={rows.filter((a) => a.status === "interviewing").length} />
        <Stat label="Offers" value={rows.filter((a) => a.status === "offer").length} />
      </section>

      <StreakCards supabase={supabase} />

      <Today />

      {/* Flex, not grid: when Scout is off, Next steps takes the whole row. */}
      <div className="flex flex-col gap-4 lg:flex-row">
        <ScoutCard />
        <section aria-labelledby="next-steps" className="rounded-xl bg-surface p-2 shadow-sm lg:flex-1">
          <h2 id="next-steps" className="px-3 pb-1 pt-2 text-sm font-semibold text-slate-900">Next steps</h2>
          <Action href="/discover" icon={Compass} title="Browse new roles" body="Fresh postings, checked every few minutes." />
          <Action href="/board" icon={ListChecks} title="Update your tracker" body="Move cards as you hear back." />
          <Action href="/resume" icon={FileText} title="Polish your resume" body="Better skills, better match scores." />
          <Action href="/practice" icon={MessagesSquare} title="Practise an interview answer" body="One question a day keeps you ready." />
        </section>
      </div>
    </div>
  );
}
