"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Menu, Plus, X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useToast } from "@/components/ui/Toast";
import { DISCIPLINES, termLabel, upcomingTerms } from "@/lib/feed";
import type { FeedPulse } from "@/lib/feed";
import { CITIES, ROLES } from "@/lib/collections";
import { FREE, PRO } from "@/lib/plans";
import { formatSeenAfter } from "@/lib/speed";
import { CompanyLogo } from "@/components/CompanyLogo";
import { HeroDemo } from "@/components/landing/HeroDemo";
import { Tour } from "@/components/landing/Tour";
import { EASE } from "@/components/landing/demo";

const FAQ = [
  {
    q: "Where do the jobs come from?",
    a: "Straight from employers' own job boards (Greenhouse, Lever, Ashby, Workday and more) and community-kept internship lists. Boards of companies that are hiring are checked every 5 minutes, the rest every hour. You always apply on the employer's site.",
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
    a: "$7.99 CAD a month, or $29 CAD for a four-month co-op term (about $7.25 a month). Both start with a 7-day free trial; a card is needed and you can cancel before it ends.",
  },
  {
    q: "Can I bring my existing spreadsheet?",
    a: "Yes. Import a CSV into your board and every application keeps its stage, dates and notes. You can export everything again at any time.",
  },
];

const NAV = [
  { href: "/discover", label: "Feed" },
  { href: "/guide", label: "Guide" },
  { href: "/pricing", label: "Pricing" },
];

const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-slate-950 font-medium text-background transition hover:bg-white active:scale-[0.98]";
const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium text-slate-950 ring-1 ring-inset ring-white/[0.12] transition hover:bg-white/[0.04] hover:ring-white/[0.2] active:scale-[0.98]";

function Header() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-background/75 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-8 px-4 sm:px-6">
        <Link href="/" aria-label="Trackr home" className="font-wordmark text-[22px] font-semibold leading-none text-slate-950">
          trackr
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="text-[14px] text-slate-600 transition-colors hover:text-slate-950">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-5">
          <Link href="/login" className="hidden text-[14px] text-slate-600 transition-colors hover:text-slate-950 sm:inline">
            Sign in
          </Link>
          <Link href="/login?next=/home" className={`${btnPrimary} h-9 px-3.5 text-[14px]`}>
            Get started free
          </Link>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            className="-mr-2 rounded-lg p-2 text-slate-700 hover:bg-white/[0.05] md:hidden"
          >
            {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.nav
            id="mobile-menu"
            aria-label="Main"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: EASE }}
            className="border-t border-white/[0.08] px-4 pb-4 pt-2 md:hidden"
          >
            {[...NAV, { href: "/login", label: "Sign in" }].map((n) => (
              <Link key={n.href} href={n.href} className="block rounded-lg px-3 py-3 text-[15px] text-slate-800 hover:bg-white/[0.04]">
                {n.label}
              </Link>
            ))}
          </motion.nav>
        )}
      </AnimatePresence>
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
    `cursor-pointer rounded-full px-3.5 py-1.5 text-[13.5px] transition has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
      on ? "bg-slate-950 text-background" : "text-slate-700 ring-1 ring-inset ring-white/[0.1] hover:bg-white/[0.04]"
    }`;
  const group = (legend: string, name: string, options: { v: string; l: string }[], value: string, set: (v: string) => void) => (
    <fieldset className="flex flex-wrap items-center gap-2">
      <legend className="sr-only">{legend}</legend>
      <span aria-hidden className="mr-1 w-11 font-mono text-[11px] uppercase tracking-[0.08em] text-slate-500">{legend}</span>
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
      <button type="submit" className={`${btnPrimary} h-11 shrink-0 px-5 text-[15px]`}>
        Show roles <ArrowRight className="h-4 w-4" aria-hidden />
      </button>
    </form>
  );
}

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <ul className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
      {FAQ.map(({ q, a }, i) => (
        <li key={q}>
          <h3>
            <button
              type="button"
              id={`faq-q${i}`}
              aria-expanded={open === i}
              aria-controls={`faq-a${i}`}
              onClick={() => setOpen(open === i ? null : i)}
              className="flex w-full items-center justify-between gap-6 py-4 text-left text-[15.5px] font-medium text-slate-950 outline-none focus-visible:text-accent"
            >
              {q}
              <Plus className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-300 ${open === i ? "rotate-45" : ""}`} aria-hidden />
            </button>
          </h3>
          <AnimatePresence initial={false}>
            {open === i && (
              <motion.div
                id={`faq-a${i}`}
                role="region"
                aria-labelledby={`faq-q${i}`}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.3, ease: EASE }}
                className="overflow-hidden"
              >
                <p className="max-w-[62ch] pb-5 text-[15px] leading-relaxed text-slate-600">{a}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </li>
      ))}
    </ul>
  );
}

function Footer() {
  const link = "block py-1 text-slate-600 transition-colors hover:text-slate-950";
  return (
    <footer className="border-t border-white/[0.08]">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-14 text-[14px] sm:grid-cols-2 sm:px-6 lg:grid-cols-[2fr_1fr_1fr_1fr]">
        <div>
          <p className="font-wordmark text-[22px] font-semibold leading-none text-slate-950">trackr</p>
          <p className="mt-4 max-w-[34ch] leading-relaxed text-slate-600">
            Canadian tech internships, co-ops and new grad roles, straight from company job boards. Listings link to the original postings.
          </p>
        </div>
        <nav aria-label="Jobs by city">
          <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.08em] text-slate-500">By city</h2>
          {CITIES.map((c) => (
            <Link key={c.slug} href={`/internships/${c.slug}`} className={link}>{c.name}</Link>
          ))}
        </nav>
        <nav aria-label="Jobs by role">
          <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.08em] text-slate-500">By role</h2>
          {ROLES.map((r) => (
            <Link key={r.slug} href={`/roles/${r.slug}`} className={link}>{r.name}</Link>
          ))}
        </nav>
        <nav aria-label="Trackr">
          <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.08em] text-slate-500">Trackr</h2>
          <Link href="/discover" className={link}>All jobs</Link>
          <Link href="/features" className={link}>Features</Link>
          <Link href="/extension" className={link}>Autofill extension</Link>
          <Link href="/guide" className={link}>Internship guide</Link>
          <Link href="/mcp" className={link}>Use with AI assistants</Link>
          <Link href="/pricing" className={link}>Pricing</Link>
          <Link href="/feedback" className={link}>Feedback</Link>
        </nav>
      </div>
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] px-4 py-6 text-[13px] text-slate-500 sm:px-6">
        <p>© {new Date().getFullYear()} Trackr. Made in Canada.</p>
        <nav aria-label="Legal" className="flex gap-6">
          <Link href="/privacy" className="hover:text-slate-950">Privacy</Link>
          <Link href="/terms" className="hover:text-slate-950">Terms</Link>
        </nav>
      </div>
    </footer>
  );
}

export default function Landing({
  totalRoles,
  companyCount,
  topCompanies,
  pulse,
  limits,
  report,
  guides,
}: {
  totalRoles: number;
  companyCount: number;
  topCompanies: { name: string; domain: string | null; roles: number }[];
  pulse: FeedPulse;
  /** Monthly AI allowances per feature; free is 0 when the tool is Pro-only. */
  limits: { label: string; free: number; pro: number }[];
  report: { slug: string; name: string; total: number; companies: number; lines: string[] } | null;
  guides: { slug: string; title: string; description: string }[];
}) {
  const toast = useToast();

  // Account deletion lands here; the page is cached, so read the flag client-side.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deleted") !== "1") return;
    toast("Your account and all its data were deleted.");
    window.history.replaceState(null, "", "/");
  }, [toast]);

  const speedClaim = pulse.speedMedianMin != null && pulse.speedSamples >= 20;
  // Only numbers we can stand behind; a quiet database shows the check interval instead of a zero.
  const metrics = [
    totalRoles > 0 && { n: totalRoles.toLocaleString(), l: "open roles right now" },
    companyCount > 0 && { n: companyCount.toLocaleString(), l: "companies hiring" },
    speedClaim
      ? { n: formatSeenAfter(pulse.speedMedianMin!), l: "median from going live to Trackr" }
      : { n: "5 min", l: "between checks of a hiring company's board" },
  ].filter(Boolean) as { n: string; l: string }[];

  const section = "mx-auto max-w-[1200px] px-4 sm:px-6";
  const eyebrow = "font-mono text-[12px] uppercase tracking-[0.08em] text-slate-500";
  const h2 = "text-[clamp(2rem,4vw,3rem)] font-medium leading-[1.05] tracking-[-0.03em] text-slate-950";

  return (
    <MotionConfig reducedMotion="user">
      <div className="dark lp min-h-screen font-sans antialiased">
        <Header />
        <main>

        {/* B. Hero: the promise, two actions, then the product you can click. */}
        <section className={`${section} pb-20 pt-14 sm:pt-20`}>
          <div className="mx-auto max-w-[980px] text-center">
            <p className="enter inline-flex items-center gap-2 rounded-full px-3 py-1 text-[12.5px] text-slate-600 ring-1 ring-inset ring-white/[0.08]">
              <span className="relative flex h-1.5 w-1.5" aria-hidden>
                <span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60 motion-reduce:animate-none" />
                <span className="relative h-1.5 w-1.5 rounded-full bg-accent" />
              </span>
              Live
              {pulse.newToday > 0 && (
                <>
                  <span aria-hidden className="text-slate-400">·</span>
                  <span className="tabular-nums">{pulse.newToday.toLocaleString()} new roles today</span>
                </>
              )}
            </p>
            <h1 className="enter mt-6 text-balance text-[clamp(2.4rem,5.2vw,4.25rem)] font-medium leading-[1.04] tracking-[-0.03em] text-slate-950 [--d:60ms]">
              Every Canadian tech co&#8209;op, minutes after it drops.
            </h1>
            <p className="enter mx-auto mt-6 max-w-[56ch] text-pretty text-[17px] leading-relaxed text-slate-600 [--d:120ms] sm:text-lg">
              Internships, co-ops and new grad roles read straight from {companyCount > 0 ? `${companyCount.toLocaleString()} ` : ""}company job
              boards, matched against your resume, tailored honestly and tracked to the offer.
            </p>
            <div className="enter mt-9 flex flex-wrap items-center justify-center gap-3 [--d:180ms]">
              <Link href="/discover" className={`${btnPrimary} h-11 px-5 text-[15px]`}>
                Browse live roles <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <a href="#how" className={`${btnGhost} h-11 px-5 text-[15px]`}>
                Watch how it works
              </a>
            </div>
          </div>
          <div className="enter mx-auto mt-14 max-w-[1080px] [--d:280ms]">
            <HeroDemo />
          </div>
        </section>

        {/* C. Proof: who's hiring, then the three numbers. */}
        <section aria-label="Hiring on Trackr" className="border-y border-white/[0.08] py-10">
          {topCompanies.length > 0 && (
            <div className="marquee-wrap relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_10%,#000_90%,transparent)]">
              <ul className="marquee flex w-max items-center gap-12 pr-12" aria-label="Companies with open roles">
                {[...topCompanies, ...topCompanies].map((c, i) => (
                  <li
                    key={`${c.name}-${i}`}
                    aria-hidden={i >= topCompanies.length || undefined}
                    className="flex shrink-0 items-center gap-2.5 text-[15px] text-slate-600 opacity-70 grayscale transition hover:opacity-100 hover:grayscale-0"
                  >
                    <CompanyLogo name={c.name} domain={c.domain} className="h-7 w-7" />
                    {c.name}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <dl className={`${section} ${topCompanies.length > 0 ? "mt-10" : ""} grid gap-8 sm:grid-cols-3`}>
            {metrics.map((m) => (
              <div key={m.l} className="sm:border-l sm:border-white/[0.08] sm:pl-6 sm:first:border-l-0 sm:first:pl-0">
                <dt className="sr-only">{m.l}</dt>
                <dd className="font-mono text-[34px] leading-none tracking-[-0.02em] tabular-nums text-slate-950">{m.n}</dd>
                <dd className="mt-2 text-[14px] text-slate-600">{m.l}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* D. Walkthrough: four chapters, one stage. */}
        <section id="how" aria-labelledby="how-title" className={`${section} scroll-mt-14 pt-24 sm:pt-32`}>
          <p className={eyebrow}>How it works</p>
          <h2 id="how-title" className={`${h2} mt-4 max-w-[20ch]`}>From the minute it posts to the offer.</h2>
          <p className="mt-5 max-w-[52ch] text-[16px] leading-relaxed text-slate-600">
            Find, prep, apply, track, grow. You press Submit yourself, every time. Previews use sample data.
          </p>
          <Tour reportHref={report ? `/blog/reports/${report.slug}` : "/blog"} />
        </section>

        {/* E. Pricing and FAQ. */}
        <section id="pricing" aria-labelledby="pricing-title" className={`${section} scroll-mt-14 pt-24 sm:pt-32`}>
          <p className={eyebrow}>Pricing</p>
          <h2 id="pricing-title" className={`${h2} mt-4`}>Free for the feed. Pro for the edge.</h2>
          <div className="mt-12 grid gap-4 md:grid-cols-2">
            <div className="flex flex-col rounded-xl bg-surface p-6 shadow-sm sm:p-8">
              <h3 className="text-[15px] font-medium text-slate-950">Free</h3>
              <p className="mt-4 flex items-baseline gap-2">
                <span className="text-[44px] font-medium leading-none tracking-[-0.03em] tabular-nums text-slate-950">$0</span>
                <span className="text-[14px] text-slate-600">forever</span>
              </p>
              <p className="mt-3 text-[14px] text-slate-600">The whole feed and a tracker, no card.</p>
              <ul className="mt-6 flex-1 space-y-2.5 border-t border-white/[0.08] pt-6 text-[14px] text-slate-700">
                {FREE.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden /> {f}
                  </li>
                ))}
              </ul>
              <Link href="/login?next=/home" className={`${btnGhost} mt-8 h-11 px-5 text-[15px]`}>
                Start free
              </Link>
            </div>
            <div className="flex flex-col rounded-xl bg-surface p-6 ring-1 ring-inset ring-accent/40 sm:p-8">
              <h3 className="flex items-center justify-between text-[15px] font-medium text-slate-950">
                Pro
                <span className="rounded-full bg-accent/[0.12] px-2.5 py-0.5 text-[12px] font-medium text-accent">7-day free trial</span>
              </h3>
              <p className="mt-4 flex items-baseline gap-2">
                <span className="text-[44px] font-medium leading-none tracking-[-0.03em] tabular-nums text-slate-950">$7.99</span>
                <span className="text-[14px] text-slate-600">CAD / month</span>
              </p>
              <p className="mt-3 text-[14px] text-slate-600">
                Or <span className="tabular-nums">$29</span> per four-month co-op term, about <span className="tabular-nums">$7.25</span> a month.
              </p>
              <ul className="mt-6 flex-1 space-y-2.5 border-t border-white/[0.08] pt-6 text-[14px] text-slate-700">
                {PRO.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden /> {f}
                  </li>
                ))}
              </ul>
              <Link href="/pricing" className={`${btnPrimary} mt-8 h-11 px-5 text-[15px]`}>
                Start the free trial <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <p className="mt-3 text-center text-[12.5px] text-slate-500">Card required. Cancel any time before day 7.</p>
            </div>
          </div>

          <div className="mt-6 overflow-x-auto rounded-xl bg-surface p-5 shadow-sm sm:p-6">
            <table className="w-full min-w-[420px] text-left text-[14px]">
              <caption className="pb-3 text-left font-mono text-[11px] uppercase tracking-[0.08em] text-slate-500">Per month</caption>
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-500">
                  <th scope="col" className="py-2 pr-4 font-normal">Feature</th>
                  <th scope="col" className="py-2 pr-4 font-normal">Free</th>
                  <th scope="col" className="py-2 font-normal">Pro</th>
                </tr>
              </thead>
              <tbody className="text-slate-800">
                {limits.map((l) => (
                  <tr key={l.label} className="border-b border-white/[0.06]">
                    <th scope="row" className="py-2.5 pr-4 font-normal">{l.label}</th>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">{l.free || <span className="font-sans text-slate-500">Pro only</span>}</td>
                    <td className="py-2.5 font-mono tabular-nums">{l.pro}</td>
                  </tr>
                ))}
                <tr className="border-b border-white/[0.06]">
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

        {/* Latest report and guides. */}
        <section aria-labelledby="reports-title" className={`${section} scroll-mt-14 pt-24 sm:pt-32`}>
          <p className={eyebrow}>Reports and guides</p>
          <h2 id="reports-title" className={`${h2} mt-4 max-w-[22ch]`}>What Canadian tech is hiring, in plain numbers.</h2>
          <div className="mt-12 grid gap-4 lg:grid-cols-2">
            {report && (
              <Link href={`/blog/reports/${report.slug}`} className="lift flex flex-col rounded-xl bg-surface p-6 shadow-sm sm:p-8">
                <span className={eyebrow}>Latest report · {report.name}</span>
                <span className="mt-4 flex gap-8">
                  <span>
                    <span className="block font-mono text-[34px] leading-none tabular-nums text-slate-950">{report.total.toLocaleString("en-CA")}</span>
                    <span className="mt-2 block text-[13px] text-slate-600">new roles</span>
                  </span>
                  <span>
                    <span className="block font-mono text-[34px] leading-none tabular-nums text-slate-950">{report.companies.toLocaleString("en-CA")}</span>
                    <span className="mt-2 block text-[13px] text-slate-600">companies</span>
                  </span>
                </span>
                <span className="mt-5 text-[14.5px] leading-relaxed text-slate-600">{report.lines.join(" ")}</span>
                <span className="mt-5 inline-flex items-center gap-1.5 text-[14px] font-medium text-accent">
                  Read the report <ArrowRight className="h-4 w-4" aria-hidden />
                </span>
              </Link>
            )}
            <div className={`rounded-xl bg-surface p-6 shadow-sm sm:p-8 ${report ? "" : "lg:col-span-2"}`}>
              <span className={eyebrow}>Guides</span>
              <ul className="mt-4 divide-y divide-white/[0.08]">
                {guides.map((g) => (
                  <li key={g.slug}>
                    <Link href={`/blog/${g.slug}`} className="block py-3 hover:text-accent">
                      <span className="block text-[15px] font-medium text-slate-950">{g.title}</span>
                      <span className="mt-0.5 block text-[13.5px] text-slate-600">{g.description}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href="/blog" className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-accent">
                All guides and reports <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>

          <div className="mt-24 grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
            <h2 className="text-[28px] font-medium leading-tight tracking-[-0.02em] text-slate-950">Good to know</h2>
            <Faq />
          </div>
        </section>

        {/* F. Closing CTA. */}
        <section aria-labelledby="cta-title" className={`${section} pb-24 pt-24 sm:pb-32 sm:pt-32`}>
          <h2 id="cta-title" className="max-w-[16ch] text-[clamp(2.25rem,5vw,3.75rem)] font-medium leading-[1.02] tracking-[-0.03em] text-slate-950">
            Stop refreshing 40 career pages.
          </h2>
          <p className="mt-5 max-w-[48ch] text-[16px] leading-relaxed text-slate-600">
            Pick what you&apos;re after and the feed opens with it applied. Save any role to your board in one click.
          </p>
          <QuickFilter />
        </section>

        </main>
        <Footer />
      </div>
    </MotionConfig>
  );
}
