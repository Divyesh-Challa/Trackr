"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Menu, Plus, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { DISCIPLINES, termLabel, upcomingTerms } from "@/lib/feed";
import type { FeedPulse } from "@/lib/feed";
import { CITIES, ROLES } from "@/lib/collections";
import { FREE, PRO } from "@/lib/plans";
import { formatSeenAfter } from "@/lib/speed";
import { TRIAL_PRICE_LINE, TRIAL_VALUE_LINE, WATERLOO_EARNINGS_URL } from "@/lib/first-win";
import type { PanelRow } from "@/lib/landing-stats";
import type { Card } from "@/lib/social-cards";
import { TailorBulletView } from "@/components/TailorBulletView";
import { CompanyLogo } from "@/components/CompanyLogo";
import { Walkthrough } from "@/components/landing/Walkthrough";

const FAQ = [
  {
    q: "How is Trackr different from csjobs.ca or Simplify?",
    a: "Every role on Trackr is free to see and gets a match score, with no sample-only tier. Trackr measures how long a role took to reach it after posting, and the AI never adds a number you didn't write. You always press Submit yourself. Their autofill covers more application systems today; Trackr's extension covers Greenhouse, Lever and Ashby.",
  },
  {
    q: "Where do the jobs come from?",
    a: "From employers' own job boards (Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Recruitee and Workable) and from community-kept internship lists. Boards of companies that are hiring are checked every 5 minutes, the rest every hour. You always apply on the employer's site.",
  },
  {
    q: "Are closed or fake postings filtered out?",
    a: "A role drops off once it disappears from the employer's board. Reposts of the same role are labelled, and pay is only shown when the posting states it.",
  },
  {
    q: "How does the match score work?",
    a: "Trackr splits each posting into required skills and nice-to-haves and compares them with the skills on your resume, with required skills counted twice. It's a quick guide, not a verdict: a 40% match can still be worth applying to.",
  },
  {
    q: "What does honest tailoring mean?",
    a: "The tailor rewrites bullets you already have in the words the job uses. It won't add a tool, number or title that isn't on your resume, and you review every change before it goes anywhere. You always press Submit yourself.",
  },
  {
    q: "What does Pro cost?",
    a: "$7.99 CAD a month, $29 CAD for a four-month co-op term (about $7.25 a month), or $80 CAD a year for three terms (about $6.67 a month). Every plan starts with a 7-day free trial; a card is needed and you can cancel before it ends.",
  },
  {
    q: "Can I bring my existing spreadsheet?",
    a: "Yes. Import a CSV into your board and every application keeps its stage, dates and notes. You can export everything again at any time.",
  },
];

function ValueLine() {
  return (
    <>
      {TRIAL_VALUE_LINE}{" "}
      <a href={WATERLOO_EARNINGS_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-slate-950 underline-offset-4 hover:underline">See the figures</a>
    </>
  );
}

/** Row label, then Trackr, CS job boards, and AI agents. Described by kind, never by name; the boards' price is approximate and needs rechecking when theirs moves. */
const COMPARE: [string, string, string, string][] = [
  ["Whole feed free", "Yes, every role", "Often a sample on the free tier", "Free to start, with limits"],
  ["Company boards checked", "Every 5 minutes for companies hiring", "Daily to hourly", "Varies"],
  ["Application autofill", "Greenhouse, Lever and Ashby", "Some cover more systems than Trackr", "Fills and sends for you"],
  ["Who presses Submit", "You", "You", "The agent"],
  ["Paid plan", "$7.99 a month or $29 a term", "About $8 a month", "Varies"],
];

const NAV = [
  { href: "/discover", label: "Feed" },
  { href: "/guide", label: "Guide" },
  { href: "/pricing", label: "Pricing" },
];

const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-slate-950 font-medium text-background press hover:bg-slate-800";
const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium text-slate-950 shadow-sm press hover:bg-slate-100";

function Header() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-background/75 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-8 px-4 sm:px-6">
        <Link href="/" aria-label="Trackr home" className="font-wordmark text-lg font-semibold leading-none text-slate-950">
          trackr
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="text-sm text-slate-600 transition-colors hover:text-slate-950">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-5">
          <Link href="/login" className="hidden text-sm text-slate-600 transition-colors hover:text-slate-950 sm:inline">
            Sign in
          </Link>
          <Link href="/login?next=/onboarding" className={`${btnPrimary} h-9 px-3.5 text-sm`}>
            Get started free
          </Link>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            className="-mr-2 rounded-lg p-2 text-slate-700 hover:bg-slate-100 md:hidden"
          >
            {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-menu" aria-label="Main" className="pop-in border-t border-slate-200 px-4 pb-4 pt-2 md:hidden">
            {[...NAV, { href: "/login", label: "Sign in" }].map((n) => (
              <Link key={n.href} href={n.href} className="block rounded-lg px-3 py-3 text-base text-slate-800 hover:bg-slate-100">
                {n.label}
              </Link>
            ))}
        </nav>
      )}
    </header>
  );
}

/** The quick filter: pick a discipline and a term, land in the feed with both applied. */
function QuickFilter() {
  const router = useRouter();
  const terms = upcomingTerms(new Date(), 3);
  const roles = DISCIPLINES.slice(0, 4);
  const [role, setRole] = useState<string>(roles[0].code);
  const [term, setTerm] = useState<string>(terms[0]);
  const pill = (on: boolean) =>
    `cursor-pointer rounded-full px-3.5 py-1.5 text-sm transition has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
 on ? "bg-slate-950 text-background" : "text-slate-700 shadow-sm hover:bg-slate-100"
 }`;
  const group = (legend: string, name: string, options: { v: string; l: string }[], value: string, set: (v: string) => void) => (
    <fieldset className="flex flex-wrap items-center gap-2">
      <legend className="sr-only">{legend}</legend>
      <span aria-hidden className="mr-1 w-11 font-mono text-xs uppercase tracking-[0.08em] text-slate-500">{legend}</span>
      {options.map((o) => (
        <label key={o.v} className={pill(value === o.v)}>
          <input type="radio" name={name} value={o.v} checked={value === o.v} onChange={() => set(o.v)} className="sr-only" />
          {o.l}
        </label>
      ))}
    </fieldset>
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const p = new URLSearchParams();
        if (role) p.set("discipline", role);
        if (term) p.set("term", term);
        router.push(`/discover?${p}`);
      }}
      className="mt-10 flex flex-col gap-5 rounded-xl bg-surface p-5 shadow-sm sm:p-6 lg:flex-row lg:items-end lg:justify-between"
    >
      <div className="space-y-3">
        {group("Role", "role", [...roles.map((d) => ({ v: d.code, l: d.label })), { v: "", l: "Any" }], role, setRole)}
        {group("Term", "term", [...terms.map((t) => ({ v: t, l: termLabel(t) })), { v: "", l: "Any" }], term, setTerm)}
      </div>
      <button type="submit" className={`${btnPrimary} h-11 shrink-0 px-5 text-base`}>
        Show roles <ArrowRight className="h-4 w-4" aria-hidden />
      </button>
    </form>
  );
}

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <ul className="divide-y divide-slate-200 border-y border-slate-200">
      {FAQ.map(({ q, a }, i) => (
        <li key={q}>
          <h3>
            <button
              type="button"
              id={`faq-q${i}`}
              aria-expanded={open === i}
              aria-controls={`faq-a${i}`}
              onClick={() => setOpen(open === i ? null : i)}
              className="flex w-full items-center justify-between gap-6 py-4 text-left text-base font-medium text-slate-950 outline-none focus-visible:text-accent"
            >
              {q}
              <Plus className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-300 ${open === i ? "rotate-45" : ""}`} aria-hidden />
            </button>
          </h3>
          {open === i && (
            <div id={`faq-a${i}`} role="region" aria-labelledby={`faq-q${i}`} className="rise-in">
              <p className="max-w-[62ch] pb-5 text-base leading-relaxed text-slate-600">{a}</p>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function Footer({ discordUrl }: { discordUrl: string | null }) {
  const link = "block py-1 text-slate-600 transition-colors hover:text-slate-950";
  return (
    <footer className="border-t border-slate-200">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-14 text-sm sm:grid-cols-2 sm:px-6 lg:grid-cols-[2fr_1fr_1fr_1fr]">
        <div>
          <p className="font-wordmark text-lg font-semibold leading-none text-slate-950">trackr</p>
          <p className="mt-4 max-w-[34ch] leading-relaxed text-slate-600">
            Canadian tech internships, co-ops and new grad roles, from company job boards and community lists. Listings link to the original postings.
          </p>
        </div>
        <nav aria-label="Jobs by city">
          <h2 className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-slate-500">By city</h2>
          {CITIES.map((c) => (
            <Link key={c.slug} href={`/internships/${c.slug}`} className={link}>{c.name}</Link>
          ))}
        </nav>
        <nav aria-label="Jobs by role">
          <h2 className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-slate-500">By role</h2>
          {ROLES.map((r) => (
            <Link key={r.slug} href={`/roles/${r.slug}`} className={link}>{r.name}</Link>
          ))}
        </nav>
        <nav aria-label="Trackr">
          <h2 className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-slate-500">Trackr</h2>
          <Link href="/discover" className={link}>All jobs</Link>
          <Link href="/features" className={link}>Features</Link>
          <Link href="/extension" className={link}>Autofill extension</Link>
          <Link href="/guide" className={link}>Internship guide</Link>
          <Link href="/mcp" className={link}>Use with AI assistants</Link>
          <Link href="/pricing" className={link}>Pricing</Link>
          <Link href="/feedback" className={link}>Feedback</Link>
          {discordUrl && (
            <a href={discordUrl} target="_blank" rel="noopener noreferrer" className={link}>Join the Discord</a>
          )}
        </nav>
      </div>
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-6 text-sm text-slate-500 sm:px-6">
        <p>© {new Date().getFullYear()} Trackr. Made in Canada.</p>
        <nav aria-label="Legal" className="flex gap-6">
          <Link href="/privacy" className="hover:text-slate-950">Privacy</Link>
          <Link href="/terms" className="hover:text-slate-950">Terms</Link>
        </nav>
      </div>
    </footer>
  );
}

/** Moves the cursor light on whichever .glow card is under the pointer. */
function followCursor(e: React.PointerEvent) {
  const card = (e.target as Element).closest<HTMLElement>(".glow");
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${e.clientX - r.left}px`);
  card.style.setProperty("--my", `${e.clientY - r.top}px`);
}

export default function Landing({
  totalRoles,
  companyCount,
  topCompanies,
  pulse,
  limits,
  report,
  guides,
  discordUrl,
  proof,
  panel,
  termCounts,
  cards,
  founder,
}: {
  totalRoles: number;
  /** Each number is null when it is under its floor. */
  proof: { open: number | null; speedMin: number | null; boardOnly: number | null; outsideCs: number | null };
  /** The newest board roles with a measured posting-to-seen gap. */
  panel: PanelRow[];
  termCounts: { term: string; n: number }[];
  cards: Pick<Card, "id" | "eyebrow" | "big" | "headline" | "rows" | "path">[];
  founder: { name: string; school: string; line: string };
  companyCount: number;
  topCompanies: { name: string; domain: string | null; roles: number }[];
  pulse: FeedPulse;
  /** Monthly AI allowances per feature; free is 0 when the tool is Pro-only. */
  limits: { label: string; free: number; pro: number }[];
  report: { slug: string; name: string; total: number; companies: number; lines: string[] } | null;
  guides: { slug: string; title: string; description: string }[];
  /** Invite link from DISCORD_INVITE_URL; the footer shows no Discord link without it. */
  discordUrl: string | null;
}) {
  const toast = useToast();

  // Account deletion lands here; the page is cached, so read the flag client-side.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deleted") !== "1") return;
    toast("Your account and all its data were deleted.");
    window.history.replaceState(null, "", "/");
  }, [toast]);

  const proofItems = [
    proof.open !== null && { n: proof.open.toLocaleString("en-CA"), l: "open roles right now" },
    proof.speedMin !== null && { n: formatSeenAfter(proof.speedMin), l: "median from posting to Trackr, last 14 days" },
    proof.boardOnly !== null && { n: proof.boardOnly.toLocaleString("en-CA"), l: "company-board roles that no community list has" },
    proof.outsideCs !== null && { n: proof.outsideCs.toLocaleString("en-CA"), l: "roles outside software, data and security" },
  ].filter(Boolean) as { n: string; l: string }[];

  const section = "mx-auto max-w-[1200px] px-4 sm:px-6";
  const eyebrow = "font-mono text-xs uppercase tracking-[0.08em] text-slate-500";
  const h2 = "font-display text-headline text-slate-950";
  const counts = totalRoles > 0 ? `${totalRoles.toLocaleString("en-CA")} open roles${companyCount > 0 ? ` at ${companyCount.toLocaleString("en-CA")} Canadian employers` : ""}, and the boards` : "The boards";

  return (
    <div className="grain min-h-screen bg-background font-sans antialiased" onPointerMove={followCursor}>
        <Header />
        <main>

        {/* Hero: the promise and the proof side by side. */}
        <section className={`${section} pb-20 pt-10 sm:pt-14`}>
          <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs text-slate-600 shadow-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
                Live
                {pulse.newToday > 0 && (
                  <>
                    <span aria-hidden className="text-slate-400">·</span>
                    <span className="tabular-nums">{pulse.newToday.toLocaleString()} new roles today</span>
                  </>
                )}
              </p>
              <h1 className="mt-5 text-balance font-display text-display text-slate-950">
                Find Canadian tech co&#8209;ops minutes after they post. Free.
              </h1>
              <p className="mt-5 max-w-[56ch] text-pretty text-lg leading-relaxed text-slate-600">
                {counts} of companies that are hiring are checked every 5 minutes. No role sits behind a paywall, every role gets a match score against your resume, and the AI only uses your own words.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link href="/login?next=/onboarding" className={`${btnPrimary} h-11 px-5 text-base`}>
                  Get started free <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
                <Link href="/discover" className={`${btnGhost} h-11 px-5 text-base`}>
                  {totalRoles > 0 ? `Browse ${totalRoles.toLocaleString("en-CA")} roles` : "Browse roles"}
                </Link>
              </div>
              <p className="mt-4 text-sm text-slate-600">No card. The whole feed stays free.</p>
            </div>

            <div className="rounded-xl bg-surface p-5 shadow-md sm:p-6" aria-labelledby="panel-title">
              <h2 id="panel-title" className={eyebrow}>Newest from company boards</h2>
              {panel.length > 0 ? (
                <ul className="mt-4 divide-y divide-slate-200">
                  {panel.map((r) => (
                    <li key={`${r.company}-${r.title}`} className="flex items-center gap-3 py-3">
                      <CompanyLogo name={r.company} domain={r.domain} className="h-8 w-8 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-base font-medium text-slate-950">{r.title}</span>
                        <span className="block truncate text-sm text-slate-600">
                          {[r.company, r.city, r.term ? termLabel(r.term) : null].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-mono text-sm tabular-nums text-accent">{formatSeenAfter(r.minutes)}</span>
                        <span className="block text-xs text-slate-500">to Trackr</span>
                      </span>
                      <Link href="/login?next=/discover" aria-label={`Save ${r.title} at ${r.company}`} className={`${btnGhost} h-8 shrink-0 px-3 text-sm`}>
                        Save
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-base leading-relaxed text-slate-600">
                  Boards of companies that are hiring are checked every 5 minutes, and new roles appear here with the minutes they took to reach Trackr.
                </p>
              )}
              <p className="mt-4 border-t border-slate-200 pt-4 text-sm text-slate-600">
                {proof.speedMin !== null ? (
                  <>Median <span className="font-mono tabular-nums text-slate-950">{proof.speedMin}</span> min from posting to Trackr, last 14 days.</>
                ) : (
                  <>Minutes are measured from the posting time on the company&apos;s own board.</>
                )}
              </p>
            </div>
          </div>
        </section>

        {/* Proof: who's hiring, then the live numbers. */}
        <section aria-label="Hiring on Trackr" className="border-y border-slate-200 py-10">
          {topCompanies.length > 0 && (
            <ul className={`${section} flex flex-wrap items-center justify-center gap-x-10 gap-y-5`} aria-label="Companies with open roles">
              {topCompanies.slice(0, 12).map((c) => (
                <li key={c.name} className="flex items-center gap-2.5 text-base text-slate-600">
                  <CompanyLogo name={c.name} domain={c.domain} className="h-7 w-7" />
                  {c.name}
                </li>
              ))}
            </ul>
          )}
          {proofItems.length > 0 && (
            <dl className={`${section} ${topCompanies.length > 0 ? "mt-10" : ""} grid gap-8 sm:grid-cols-2 lg:grid-cols-4`}>
              {proofItems.map((m) => (
                <div key={m.l} className="lg:border-l lg:border-slate-200 lg:pl-6 lg:first:border-l-0 lg:first:pl-0">
                  <dt className="sr-only">{m.l}</dt>
                  <dd className="font-mono text-headline leading-none tracking-[-0.02em] tabular-nums text-slate-950">{m.n}</dd>
                  <dd className="mt-2 max-w-[24ch] text-sm text-slate-600">{m.l}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        {/* Why Trackr. */}
        <section id="why" aria-labelledby="why-title" className={`${section} scroll-mt-14 pt-24 sm:pt-32`}>
          <p className={eyebrow}>Why Trackr</p>
          <h2 id="why-title" className={`${h2} mt-4 max-w-[24ch]`}>The whole feed, found fast, and your own words.</h2>
          <div className="mt-12 grid gap-4 md:grid-cols-2">
            <div className="glow rounded-xl bg-surface p-6 shadow-sm sm:p-8">
              <h3 className="text-base font-medium text-slate-950">The whole feed is free</h3>
              <p className="mt-3 text-base leading-relaxed text-slate-600">
                Every role{totalRoles > 0 ? `, all ${totalRoles.toLocaleString("en-CA")} of them,` : ""} and its match score is free to see. Some boards show only a sample on the free tier and keep the rest for paying students.
              </p>
            </div>
            <div className="glow rounded-xl bg-surface p-6 shadow-sm sm:p-8">
              <h3 className="text-base font-medium text-slate-950">Minutes, measured</h3>
              <p className="mt-3 text-base leading-relaxed text-slate-600">
                {proof.speedMin !== null
                  ? `The 14-day median from a company posting a role to Trackr showing it is ${proof.speedMin} minutes. `
                  : "Boards of companies that are hiring are checked every 5 minutes. "}
                We publish the gap for each role instead of promising speed.
              </p>
            </div>
            <div className="glow rounded-xl bg-surface p-6 shadow-sm sm:p-8">
              <h3 className="text-base font-medium text-slate-950">Tailoring that can&apos;t invent</h3>
              <p className="mt-3 text-base leading-relaxed text-slate-600">
                A rewrite that adds a number missing from your bullet is reverted to your wording. You press Submit, never Trackr.
              </p>
              <div className="mt-4">
                <TailorBulletView
                  source="Built a dashboard that cut report time"
                  rewrite="Developed a dashboard that cut report time"
                  note="Same facts, reworded. A rewrite that added a figure you didn't write would be reverted."
                />
              </div>
            </div>
            <div className="glow rounded-xl bg-surface p-6 shadow-sm sm:p-8">
              <h3 className="text-base font-medium text-slate-950">Built around co-op terms</h3>
              {termCounts.length > 0 && (
                <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-sm tabular-nums text-slate-700">
                  {termCounts.map((t) => (
                    <span key={t.term}>{termLabel(t.term)} {t.n.toLocaleString("en-CA")}</span>
                  ))}
                </p>
              )}
              <p className="mt-3 text-base leading-relaxed text-slate-600">{TRIAL_PRICE_LINE} <ValueLine /></p>
            </div>
          </div>
        </section>

        {/* Comparison by kind: no rival is named, but the boards' price column is approximate. */}
        <section aria-labelledby="compare-title" className={`${section} scroll-mt-14 pt-24 sm:pt-32`}>
          <p className={eyebrow}>How it compares</p>
          <h2 id="compare-title" className={`${h2} mt-4 max-w-[24ch]`}>Not another job board, and not an auto-applier.</h2>
          <div className="mt-12 overflow-x-auto rounded-xl bg-surface p-5 shadow-sm sm:p-6">
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="sr-only">Trackr compared with Canadian CS job boards and AI agents that apply for you</caption>
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th scope="col" className="py-2 pr-4 font-normal"><span className="sr-only">Feature</span></th>
                  <th scope="col" className="py-2 pr-4 font-medium text-slate-950">Trackr</th>
                  <th scope="col" className="py-2 pr-4 font-normal">Canadian CS job boards</th>
                  <th scope="col" className="py-2 font-normal">AI agents that apply for you</th>
                </tr>
              </thead>
              <tbody className="align-top text-slate-800">
                {COMPARE.map(([label, trackr, boards, agents]) => (
                  <tr key={label} className="border-b border-slate-200 last:border-b-0">
                    <th scope="row" className="py-3 pr-4 font-normal text-slate-600">{label}</th>
                    <td className="py-3 pr-4 font-medium text-slate-950">{trackr}</td>
                    <td className="py-3 pr-4">{boards}</td>
                    <td className="py-3">{agents}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-xs text-slate-500">Described by kind, as the products stand today. Check each product&apos;s own page for its current limits and prices.</p>
          </div>
        </section>

        {/* How it works: today's walkthrough. */}
        <section id="how" aria-labelledby="how-title" className={`${section} scroll-mt-14 pt-24 sm:pt-32`}>
          <p className={eyebrow}>How it works</p>
          <h2 id="how-title" className={`${h2} mt-4 max-w-[24ch]`}>Find it, tailor it, apply, track it.</h2>
          <div className="mx-auto mt-12 max-w-[880px]">
            <Walkthrough />
            <p className="mt-4 text-center text-sm text-slate-600">
              That&apos;s the loop. <Link href="/features" className="font-medium text-slate-950 underline-offset-4 hover:underline">See every feature</Link>
            </p>
          </div>
        </section>

        {/* This week: the weekly social cards' counts, each opening its feed filter. */}
        {(cards.length > 0 || report) && (
          <section aria-labelledby="week-title" className={`${section} scroll-mt-14 pt-24 sm:pt-32`}>
            <p className={eyebrow}>This week</p>
            <h2 id="week-title" className={`${h2} mt-4 max-w-[22ch]`}>What Canadian tech is hiring, in plain numbers.</h2>
            <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {cards.map((c) => (
                <Link key={c.id} href={c.path} className="glow lift flex flex-col rounded-xl bg-surface p-6 shadow-sm">
                  <span className={eyebrow}>{c.eyebrow}</span>
                  {c.big !== null && <span className="mt-4 font-mono text-headline leading-none tabular-nums text-slate-950">{c.big}</span>}
                  <span className="mt-3 text-base font-medium text-slate-950">{c.headline}</span>
                  {c.rows.length > 0 && (
                    <span className="mt-3 block space-y-1 text-sm text-slate-600">
                      {c.rows.map((r) => (
                        <span key={r.label} className="flex justify-between gap-4">
                          <span className="truncate">{r.label}</span>
                          <span className="shrink-0 font-mono tabular-nums">{r.value}</span>
                        </span>
                      ))}
                    </span>
                  )}
                </Link>
              ))}
              {report && (
                <Link href={`/blog/reports/${report.slug}`} className="glow lift flex flex-col rounded-xl bg-surface p-6 shadow-sm">
                  <span className={eyebrow}>Latest report · {report.name}</span>
                  <span className="mt-4 font-mono text-headline leading-none tabular-nums text-slate-950">{report.total.toLocaleString("en-CA")}</span>
                  <span className="mt-3 text-base font-medium text-slate-950">new roles at {report.companies.toLocaleString("en-CA")} companies</span>
                  <span className="mt-3 text-sm leading-relaxed text-slate-600">{report.lines.join(" ")}</span>
                  <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-medium text-accent">
                    Read the report <ArrowRight className="h-4 w-4" aria-hidden />
                  </span>
                </Link>
              )}
            </div>
          </section>
        )}

        {/* E. Pricing and FAQ. */}
        <section id="pricing" aria-labelledby="pricing-title" className={`${section} scroll-mt-14 pt-24 sm:pt-32`}>
          <p className={eyebrow}>Pricing</p>
          <h2 id="pricing-title" className={`${h2} mt-4`}>Free for the feed. Pro for the edge.</h2>
          <div className="mt-12 grid gap-4 md:grid-cols-2">
            <div className="glow flex flex-col rounded-xl bg-surface p-6 shadow-sm sm:p-8">
              <h3 className="text-base font-medium text-slate-950">Free</h3>
              <p className="mt-4 flex items-baseline gap-2">
                <span className="font-display text-headline tabular-nums text-slate-950">$0</span>
                <span className="text-sm text-slate-600">forever</span>
              </p>
              <p className="mt-3 text-sm text-slate-600">The whole feed and a tracker, no card.</p>
              <ul className="mt-6 flex-1 space-y-2.5 border-t border-slate-200 pt-6 text-sm text-slate-700">
                {FREE.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden /> {f}
                  </li>
                ))}
              </ul>
              <Link href="/login?next=/onboarding" className={`${btnGhost} mt-8 h-11 px-5 text-base`}>
                Start free
              </Link>
            </div>
            <div className="glow flex flex-col rounded-xl bg-surface p-6 shadow-md ring-1 ring-inset ring-accent/40 sm:p-8">
              <h3 className="flex items-center justify-between text-base font-medium text-slate-950">
                Pro
                <span className="rounded-full bg-accent/[0.12] px-2.5 py-0.5 text-xs font-medium text-accent">7-day free trial</span>
              </h3>
              <p className="mt-4 flex items-baseline gap-2">
                <span className="font-display text-headline tabular-nums text-slate-950">$7.99</span>
                <span className="text-sm text-slate-600">CAD / month</span>
              </p>
              <p className="mt-3 text-sm text-slate-600">
                Or <span className="tabular-nums">$29</span> per four-month co-op term (about <span className="tabular-nums">$7.25</span> a month), or three terms for <span className="tabular-nums">$80</span> a year (about <span className="tabular-nums">$6.67</span> a month).
              </p>
              <p className="mt-3 text-sm text-slate-600"><ValueLine /></p>
              <ul className="mt-6 flex-1 space-y-2.5 border-t border-slate-200 pt-6 text-sm text-slate-700">
                {PRO.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden /> {f}
                  </li>
                ))}
              </ul>
              <Link href="/pricing" className={`${btnPrimary} mt-8 h-11 px-5 text-base`}>
                Start the free trial <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <p className="mt-3 text-center text-xs text-slate-500">Card required. Cancel any time before day 7.</p>
            </div>
          </div>

          <div className="mt-6 overflow-x-auto rounded-xl bg-surface p-5 shadow-sm sm:p-6">
            <table className="w-full min-w-[420px] text-left text-sm">
              <caption className="pb-3 text-left font-mono text-xs uppercase tracking-[0.08em] text-slate-500">Per month</caption>
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th scope="col" className="py-2 pr-4 font-normal">Feature</th>
                  <th scope="col" className="py-2 pr-4 font-normal">Free</th>
                  <th scope="col" className="py-2 font-normal">Pro</th>
                </tr>
              </thead>
              <tbody className="text-slate-800">
                {limits.map((l) => (
                  <tr key={l.label} className="border-b border-slate-200">
                    <th scope="row" className="py-2.5 pr-4 font-normal">{l.label}</th>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">{l.free || <span className="font-sans text-slate-500">Pro only</span>}</td>
                    <td className="py-2.5 font-mono tabular-nums">{l.pro}</td>
                  </tr>
                ))}
                <tr className="border-b border-slate-200">
                  <th scope="row" className="py-2.5 pr-4 font-normal">Instant alerts</th>
                  <td className="py-2.5 pr-4">First 3 a day</td>
                  <td className="py-2.5">Every match</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2.5 pr-4 font-normal">Active applications</th>
                  <td className="py-2.5 pr-4 font-mono tabular-nums">50</td>
                  <td className="py-2.5">Unlimited</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Founder note: who is behind it, in the founder's words. */}
        <section aria-labelledby="founder-title" className={`${section} pt-24 sm:pt-32`}>
          <figure className="max-w-[62ch] rounded-xl bg-surface p-6 shadow-sm sm:p-8">
            <h2 id="founder-title" className={eyebrow}>Who built it</h2>
            <blockquote className="mt-4 text-lg leading-relaxed text-slate-800">{founder.line}</blockquote>
            <figcaption className="mt-4 text-sm text-slate-600">
              <span className="font-medium text-slate-950">{founder.name}</span>
              {founder.school && <>, {founder.school}</>}
            </figcaption>
          </figure>
        </section>

        {/* Guides and FAQ. */}
        <section aria-labelledby="guides-title" className={`${section} scroll-mt-14 pt-24 sm:pt-32`}>
          <p className={eyebrow}>Guides</p>
          <h2 id="guides-title" className={`${h2} mt-4 max-w-[22ch]`}>Read before you apply.</h2>
          <div className="mt-12 rounded-xl bg-surface p-6 shadow-sm sm:p-8">
            <ul className="divide-y divide-slate-200">
              {guides.map((g) => (
                <li key={g.slug}>
                  <Link href={`/blog/${g.slug}`} className="block py-3 hover:text-accent">
                    <span className="block text-base font-medium text-slate-950">{g.title}</span>
                    <span className="mt-0.5 block text-sm text-slate-600">{g.description}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link href="/blog" className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent">
              All guides and reports <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>

          <div className="mt-24 grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
            <h2 className="font-display text-title text-slate-950">Good to know</h2>
            <Faq />
          </div>
        </section>

        {/* F. Closing CTA. */}
        <section aria-labelledby="cta-title" className={`${section} pb-24 pt-24 sm:pb-32 sm:pt-32`}>
          <h2 id="cta-title" className="max-w-[16ch] font-display text-display text-slate-950">
            Stop refreshing 40 career pages.
          </h2>
          <p className="mt-5 max-w-[48ch] text-base leading-relaxed text-slate-600">
            Pick what you&apos;re after and the feed opens with it applied. Save any role to your board in one click.
          </p>
          <Link href="/login?next=/onboarding" className={`${btnPrimary} mt-7 h-11 px-5 text-base`}>
            Get started free <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
          <QuickFilter />
        </section>

        </main>
        <Footer discordUrl={discordUrl} />
    </div>
  );
}
