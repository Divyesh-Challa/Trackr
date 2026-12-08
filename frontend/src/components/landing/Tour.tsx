"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { motion, useReducedMotion, useScroll } from "framer-motion";
import { Check, Flame, Sparkles } from "lucide-react";
import { CompanyLogo } from "@/components/CompanyLogo";
import { SAMPLE_ROLES } from "./demo";

/** Every preview below is sample data, drawn in our own code; the signed-in app only ever shows real rows. */
const box = "rounded-lg bg-white/[0.03] ring-1 ring-inset ring-white/[0.06]";
const faint = "text-[11px] text-slate-500";

function Row({ i }: { i: number }) {
  const r = SAMPLE_ROLES[i];
  return (
    <div className={`${box} flex items-center gap-2.5 px-2.5 py-2`}>
      <CompanyLogo name={r.company} domain={r.domain} className="h-7 w-7" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-medium text-slate-950">{r.title}</span>
        <span className={`block truncate ${faint}`}>{r.company}</span>
      </span>
      <span className="shrink-0 rounded-full bg-accent/[0.12] px-2 py-0.5 font-mono text-[10.5px] tabular-nums text-accent">+{r.mins}m</span>
    </div>
  );
}

const PREVIEWS: Record<string, () => ReactNode> = {
  feed: () => (
    <div className="space-y-1.5">
      <Row i={0} />
      <Row i={1} />
      <Row i={2} />
    </div>
  ),
  companies: () => (
    <div className="space-y-1.5">
      {SAMPLE_ROLES.slice(0, 3).map((r, i) => (
        <div key={r.id} className={`${box} flex items-center gap-2.5 px-2.5 py-2`}>
          <CompanyLogo name={r.company} domain={r.domain} className="h-7 w-7" />
          <span className="flex-1 truncate text-[12.5px] text-slate-950">{r.company}</span>
          <span className="font-mono text-[11px] tabular-nums text-slate-500">{[6, 3, 2][i]} open</span>
        </div>
      ))}
    </div>
  ),
  alerts: () => (
    <div className="space-y-2">
      <div className={`${box} p-2.5`}>
        <p className="flex items-center gap-1.5 text-[11px] text-accent">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" /> Trackr · now
        </p>
        <p className="mt-1 text-[12.5px] text-slate-950">Backend Developer Intern at Shopify just went live.</p>
      </div>
      <div className={`${box} flex items-center justify-between px-2.5 py-2 text-[12px]`}>
        <span className="text-slate-950">Daily digest</span>
        <span className="font-mono text-slate-500">3 new matches</span>
      </div>
    </div>
  ),
  scout: () => (
    <div className="space-y-2 text-[12px]">
      <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-slate-950 px-2.5 py-1.5 text-background">Paid co-ops in Toronto with Python</p>
      <p className={`${box} max-w-[90%] px-2.5 py-1.5 text-slate-700`}>
        <Sparkles className="mr-1 inline h-3 w-3 text-accent" aria-hidden />
        Found 4. Wealthsimple matches 85% of what you list.
      </p>
    </div>
  ),
  resume: () => (
    <div className="space-y-1.5 text-[12px] leading-snug">
      <p className="text-slate-500 line-through decoration-rose-600/70">{SAMPLE_ROLES[1].before.slice(0, 64)}…</p>
      <p className="rounded-md bg-emerald-500/10 px-2 py-1 text-emerald-700">{SAMPLE_ROLES[1].after}</p>
    </div>
  ),
  practice: () => (
    <div className="space-y-2 text-[12px]">
      <p className={`${box} px-2.5 py-2 text-slate-950`}>Tell me about a time a project went off track.</p>
      <p className="flex items-center gap-1.5 text-slate-600">
        <Check className="h-3.5 w-3.5 text-accent" strokeWidth={3} aria-hidden /> Clear situation. Add what you measured.
      </p>
    </div>
  ),
  memory: () => (
    <div className="flex flex-wrap gap-1.5 text-[12px]">
      {["Prefers Toronto or remote", "Has a 4-month co-op term free", "Built a Go API at a hackathon"].map((f) => (
        <span key={f} className="rounded-full px-2.5 py-1 text-slate-700 ring-1 ring-inset ring-white/[0.1]">{f}</span>
      ))}
    </div>
  ),
  apply: () => (
    <div className="space-y-1.5">
      {[0, 1].map((i) => (
        <div key={i} className={`${box} flex items-center gap-2.5 px-2.5 py-2`}>
          <CompanyLogo name={SAMPLE_ROLES[i].company} domain={SAMPLE_ROLES[i].domain} className="h-7 w-7" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] text-slate-950">{SAMPLE_ROLES[i].title}</span>
            <span className={faint}>Closes in {[3, 9][i]} days</span>
          </span>
          <span className="shrink-0 rounded-md px-2 py-1 text-[11px] text-slate-950 ring-1 ring-inset ring-white/[0.14]">Build kit</span>
        </div>
      ))}
    </div>
  ),
  extension: () => (
    <div className={`${box} space-y-1.5 p-2.5 text-[12px]`}>
      {["Full name", "Email", "Work authorization"].map((f) => (
        <div key={f} className="flex items-center justify-between rounded bg-white/[0.04] px-2 py-1">
          <span className="text-slate-600">{f}</span>
          <Check className="h-3.5 w-3.5 text-accent" strokeWidth={3} aria-hidden />
        </div>
      ))}
      <p className="pt-1 text-center text-[11px] text-slate-500">Filled. You press Submit.</p>
    </div>
  ),
  mcp: () => (
    <div className={`${box} p-2.5 font-mono text-[11.5px] leading-relaxed`}>
      <p className="text-slate-500">&gt; any AI assistant</p>
      <p className="text-slate-950">search_jobs(&quot;ml co-op&quot;)</p>
      <p className="text-accent">update_status(&quot;Interview&quot;)</p>
    </div>
  ),
  receipts: () => (
    <div className={`${box} p-2.5 text-[12px]`}>
      <p className="font-medium text-slate-950">Submitted to Shopify</p>
      <p className={faint}>Saved copy of every answer you sent</p>
      <p className="mt-2 rounded bg-white/[0.04] px-2 py-1 text-slate-600">Why do you want to work here?</p>
    </div>
  ),
  tracker: () => (
    <div className="grid grid-cols-4 gap-1.5">
      {["Saved", "Applied", "Interview", "Offer"].map((s, i) => (
        <div key={s} className="rounded-md bg-white/[0.02] p-1.5 ring-1 ring-inset ring-white/[0.05]">
          <p className="truncate text-[9.5px] uppercase tracking-[0.05em] text-slate-500">{s}</p>
          {Array.from({ length: [3, 2, 1, 1][i] }, (_, k) => (
            <div key={k} className={`mt-1.5 h-6 rounded bg-surface shadow-sm ${i === 3 ? "ring-1 ring-accent" : ""}`} />
          ))}
        </div>
      ))}
    </div>
  ),
  insights: () => (
    <div className="space-y-2 text-[11.5px]">
      {[["Applied", 82], ["Interview", 34], ["Offer", 12]].map(([l, w]) => (
        <div key={l} className="flex items-center gap-2">
          <span className="w-16 text-slate-600">{l}</span>
          <span className="h-1.5 flex-1 rounded-full bg-white/[0.08]"><span className="block h-full rounded-full bg-slate-950" style={{ width: `${w}%` }} /></span>
        </div>
      ))}
    </div>
  ),
  streaks: () => (
    <div>
      <p className="flex items-center gap-1.5 text-[13px] text-slate-950">
        <Flame className="h-4 w-4 text-amber-600" aria-hidden /> <span className="font-mono tabular-nums">12</span> day streak
      </p>
      <div className="mt-3 flex gap-1.5">
        {[1, 1, 1, 1, 1, 0, 1].map((d, i) => (
          <span key={i} className={`h-6 flex-1 rounded ${d ? "bg-accent/70" : "bg-white/[0.06]"}`} />
        ))}
      </div>
      <p className={`mt-2 ${faint}`}>Weekly leaderboard is opt-in, handle only.</p>
    </div>
  ),
  referrals: () => (
    <div className={`${box} p-3 text-center text-[12.5px]`}>
      <p className="text-slate-950">Invite a friend</p>
      <p className="mt-1 text-accent">You both get a month of Pro</p>
    </div>
  ),
  reports: () => (
    <div className="flex h-[88px] items-end gap-1.5">
      {[40, 62, 55, 80, 100].map((h, i) => (
        <span key={i} className="flex-1 rounded-t bg-slate-950/80" style={{ height: `${h}%` }} />
      ))}
    </div>
  ),
  guides: () => (
    <ul className="space-y-1.5 text-[12.5px] text-slate-700">
      {["When Canadian co-ops hire", "Resume bullets that land", "Answering with STAR"].map((g) => (
        <li key={g} className={`${box} px-2.5 py-1.5`}>{g}</li>
      ))}
    </ul>
  ),
};

type Feature = { id: keyof typeof PREVIEWS; title: string; text: string; href: string; badge?: string };
type Chapter = { id: string; label: string; line: string; features: Feature[] };

export const CHAPTERS: Chapter[] = [
  {
    id: "find",
    label: "Find",
    line: "Roles read from company boards the minute they post, with the people hiring them.",
    features: [
      { id: "feed", title: "Live feed", href: "/discover", text: "Every Canadian co-op, internship and new grad role, with pay and eligibility only when the posting says so." },
      { id: "companies", title: "Companies", href: "/companies", text: "Who is hiring now, with each company's open roles and hiring history." },
      { id: "alerts", title: "Alerts and daily digest", href: "/settings/alerts", text: "Instant push alerts for matching postings, plus an optional morning email." },
      { id: "scout", title: "Scout", badge: "AI", href: "/discover", text: "Ask in plain words and Scout searches the feed for you." },
    ],
  },
  {
    id: "prep",
    label: "Prep",
    line: "Sharpen your pitch without inventing a single fact.",
    features: [
      { id: "resume", title: "Résumé and honest tailoring", badge: "AI", href: "/resume", text: "Rewords your own bullets in the job's words. Nothing new is added." },
      { id: "practice", title: "Interview practice", badge: "New", href: "/practice", text: "Practise real questions and get feedback on your answers." },
      { id: "memory", title: "What Trackr remembers", href: "/settings/memory", text: "Facts you approve are reused in Scout and cover letters. Edit or delete any time." },
    ],
  },
  {
    id: "apply",
    label: "Apply",
    line: "A kit for every role. You always press Submit yourself.",
    features: [
      { id: "apply", title: "Ready to apply", href: "/apply", text: "Your wishlist, soonest deadline first, with a tailored résumé, cover letter and form answers." },
      { id: "extension", title: "Autofill extension", href: "/extension", text: "Fills Greenhouse, Lever and Ashby forms from your profile." },
      { id: "mcp", title: "Use it from your AI assistant", href: "/mcp", text: "Search jobs and update your tracker from Claude and other assistants." },
      { id: "receipts", title: "Receipts", href: "/apply", text: "A saved copy of what you submitted, for every application." },
    ],
  },
  {
    id: "track",
    label: "Track",
    line: "Every application, stage by stage, to the offer.",
    features: [
      { id: "tracker", title: "Tracker", href: "/board", text: "Kanban and list views with deadlines, follow-ups, contacts and notes." },
      { id: "insights", title: "Insights", href: "/board?view=insights", text: "Your applications by stage and over time, from your own tracker." },
    ],
  },
  {
    id: "grow",
    label: "Grow",
    line: "Keep the habit, and see the market you are searching in.",
    features: [
      { id: "streaks", title: "Streaks and leaderboard", href: "/settings/leaderboard", text: "Count the days you stay on top of your search. The leaderboard is opt-in." },
      { id: "referrals", title: "Referrals", href: "/settings/referrals", text: "Invite a friend and you both get a month of Pro." },
      { id: "reports", title: "Monthly hiring reports", href: "/blog", text: "What Canadian tech hired for last month, from the postings we saw." },
      { id: "guides", title: "Guides", href: "/blog", text: "Short, practical writing on resumes, interviews and timing." },
    ],
  },
];

function Card({ f }: { f: Feature }) {
  return (
    <li className="flex min-w-0 flex-col rounded-xl bg-surface p-4 shadow-sm">
      <div aria-hidden className="h-[132px] overflow-hidden">{PREVIEWS[f.id]()}</div>
      <h4 className="mt-4 flex items-center gap-2 text-[15px] font-medium text-slate-950">
        <Link href={f.href} className="hover:text-accent focus-visible:text-accent">{f.title}</Link>
        {f.badge && <span className="rounded border border-slate-300 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-accent">{f.badge}</span>}
      </h4>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-600">{f.text}</p>
    </li>
  );
}

/** Five chapters. A rail beside (above, on phones) fills as you scroll through them; reduced motion shows it full. */
export function Tour({ reportHref = "/blog" }: { reportHref?: string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 55%", "end 55%"] });
  const [active, setActive] = useState(0);

  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && setActive(Number((e.target as HTMLElement).dataset.i))),
      { rootMargin: "-45% 0px -50% 0px" },
    );
    ref.current?.querySelectorAll("[data-i]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const fill = reduce ? 1 : scrollYProgress;
  return (
    <div ref={ref} className="mt-14 grid grid-cols-[minmax(0,1fr)] gap-x-12 lg:grid-cols-[180px_minmax(0,1fr)]">
      <nav
        aria-label="Tour chapters"
        className="sticky top-14 z-30 -mx-4 border-b border-white/[0.08] bg-background/90 px-4 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:top-28 lg:col-start-1 lg:row-start-1 lg:mx-0 lg:self-start lg:border-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none"
      >
        <div className="relative lg:pl-5">
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-white/[0.1] lg:inset-y-0 lg:left-0 lg:right-auto lg:h-auto lg:w-px" />
          <motion.span
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-px origin-left bg-accent lg:hidden"
            style={{ scaleX: fill }}
          />
          <motion.span
            aria-hidden
            className="absolute inset-y-0 left-0 hidden w-px origin-top bg-accent lg:block"
            style={{ scaleY: fill }}
          />
          <ol className="flex justify-between lg:block lg:space-y-5">
            {CHAPTERS.map((c, i) => (
              <li key={c.id}>
                <a
                  href={`#tour-${c.id}`}
                  aria-current={active === i ? "step" : undefined}
                  className={`flex items-baseline gap-2 py-3 text-[13px] transition-colors lg:py-0 lg:text-[15px] ${active === i || reduce ? "text-slate-950" : "text-slate-500"} hover:text-slate-950`}
                >
                  <span className="hidden font-mono text-[11px] tabular-nums text-slate-500 lg:inline">0{i + 1}</span>
                  {c.label}
                </a>
              </li>
            ))}
          </ol>
        </div>
      </nav>
      <div className="lg:col-start-2 lg:row-start-1">
        {CHAPTERS.map((c, i) => (
          <section
            key={c.id}
            id={`tour-${c.id}`}
            data-i={i}
            aria-labelledby={`tour-${c.id}-h`}
            className="scroll-mt-28 py-12 first:pt-8 lg:scroll-mt-20 lg:py-16"
          >
            <p className="font-mono text-[12px] tabular-nums text-slate-500">0{i + 1} / 0{CHAPTERS.length}</p>
            <h3 id={`tour-${c.id}-h`} className="mt-2 text-[clamp(1.75rem,3vw,2.25rem)] font-medium leading-tight tracking-[-0.02em] text-slate-950">
              {c.label}
            </h3>
            <p className="mt-3 max-w-[52ch] text-[16px] leading-relaxed text-slate-600">{c.line}</p>
            {c.id === "find" && (
              <p className="mt-4 flex items-center gap-4 text-[13px] text-slate-500">
                Previews use sample roles and a sample resume.
              </p>
            )}
            <ul className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
              {c.features.map((f) => (
                <Card key={f.id} f={f.id === "reports" ? { ...f, href: reportHref } : f} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
