"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { MotionConfig } from "framer-motion";
import Magnet from "@/components/ui/Magnet";
import { useToast } from "@/components/ui/Toast";
import { termLabel, upcomingTerms } from "@/lib/feed";
import type { DiscoveredJob } from "@/types";
import type { FeedPulse } from "@/lib/feed";
import { PulseLine } from "@/components/PulseLine";
import { CompanyLogo } from "@/components/CompanyLogo";
import { ResumeMatchDemo } from "@/components/landing/ResumeMatchDemo";
import { AppPreview } from "@/components/landing/AppPreview";
import { Stepper } from "@/components/landing/Stepper";
import { formatSeenAfter } from "@/lib/speed";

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
    q: "Is Trackr free?",
    a: "The feed, skill match and a tracker board for up to 50 active applications are free. Pro ($8 a month, with a 7-day free trial) adds instant alerts for new matching roles, the AI tools, like resume tailoring and cover letters, and removes the application limit.",
  },
  {
    q: "How does the match score work?",
    a: "Trackr tags each posting with the skills it asks for and compares them with the skills on your resume. It's a quick guide, not a verdict: a 40% match can still be worth applying to.",
  },
  {
    q: "Can I bring my existing spreadsheet?",
    a: "Yes. Import a CSV into your board and every application keeps its stage, dates and notes. You can export everything again at any time.",
  },
  {
    q: "Which roles are listed?",
    a: "Internships, co-ops and new grad roles in Canada across software, data and ML, hardware, IT and security, product, quant and more, including remote roles open to Canadians.",
  },
];

const where = (job: DiscoveredJob) => job.city || job.locations[0] || "Canada";

function ago(iso: string | null, now: number) {
  if (!iso) return "";
  const mins = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  return hrs < 24 ? `${hrs}h ago` : `${Math.floor(hrs / 24)}d ago`;
}

/** The closing dialog: a real search that opens the feed with the visitor's words and term. */
function SearchDialog({ totalRoles }: { totalRoles: number }) {
  const router = useRouter();
  const terms = upcomingTerms(new Date(), 2);
  const [q, setQ] = useState("firmware");
  const [term, setTerm] = useState(terms[0]);
  return (
    <form
      data-ui
      onSubmit={(e) => {
        e.preventDefault();
        const p = new URLSearchParams({ term });
        if (q.trim()) p.set("q", q.trim());
        router.push(`/discover?${p}`);
      }}
      className="w-full max-w-[440px] rounded-xl bg-surface p-6 text-slate-900 shadow-2xl"
    >
      <h3 className="text-lg font-medium">Search {totalRoles.toLocaleString()} roles</h3>
      <label htmlFor="cta-q" className="mt-5 block text-sm text-slate-600">Role, skill or company</label>
      <input
        id="cta-q"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-surface px-3 py-2.5 text-base focus:border-accent focus:outline-none"
      />
      <fieldset className="mt-4">
        <legend className="text-sm text-slate-600">Term</legend>
        <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-1">
          {terms.map((t) => (
            <label
              key={t}
              className={`cursor-pointer rounded px-3 py-2 text-center text-sm font-medium transition has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                term === t ? "bg-surface text-slate-900" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <input type="radio" name="term" value={t} checked={term === t} onChange={() => setTerm(t)} className="sr-only" />
              {termLabel(t)}
            </label>
          ))}
        </div>
      </fieldset>
      <button
        type="submit"
        className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-slate-950 font-medium text-background transition hover:bg-slate-800 active:scale-[0.98]"
      >
        Show roles <ArrowRight className="h-4 w-4" aria-hidden />
      </button>
    </form>
  );
}

export default function Landing({
  totalRoles,
  smallerCompanyRoles,
  companyCount,
  latest,
  topCompanies,
  pulse,
}: {
  totalRoles: number;
  smallerCompanyRoles: number;
  companyCount: number;
  latest: DiscoveredJob[];
  topCompanies: { name: string; domain: string | null; roles: number }[];
  pulse: FeedPulse;
}) {
  const toast = useToast();
  // Relative times render after mount so the cached page never disagrees with the browser's clock.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);

  // Account deletion lands here; the page is cached, so read the flag client-side.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deleted") !== "1") return;
    toast("Your account and all its data were deleted.");
    window.history.replaceState(null, "", "/");
  }, [toast]);

  const justPosted = [...latest]
    .sort((a, b) => (b.posted_at ?? b.created_at).localeCompare(a.posted_at ?? a.created_at))
    .slice(0, 5);
  const speedClaim = pulse.speedMedianMin != null && pulse.speedSamples >= 20;

  return (
    <MotionConfig reducedMotion="user">
      <div className="-mx-4 -mb-[7.5rem] -mt-6 sm:-mx-6">
        <div className="mx-auto max-w-[1200px] sm:border-x sm:border-slate-200">
          {/* Hero: the promise, the two actions, then the product moving. */}
          <section className="px-5 pb-16 pt-14 sm:px-10 lg:pt-24">
            <div className="enter">
              <PulseLine pulse={pulse} />
            </div>
            <h1 className="enter mt-6 max-w-[17ch] text-[clamp(2.6rem,5.6vw,4.75rem)] font-normal leading-[1.02] tracking-[-0.035em] text-slate-950 [--d:60ms]">
              Every Canadian co&#8209;op, the minute it goes live.
            </h1>
            <p className="enter mt-7 max-w-[54ch] text-lg leading-relaxed text-slate-600 [--d:120ms]">
              Tech internships, co-ops and new grad roles straight from {companyCount.toLocaleString()} company job boards.
              Scout helps you apply honestly, and your tracker follows every role to the offer.
            </p>
            <div className="enter mt-9 flex flex-wrap items-center gap-3 [--d:180ms]">
              <Magnet>
                <Link
                  href="/discover"
                  className="inline-flex items-center gap-2 rounded-full bg-slate-950 px-6 py-3 text-[15px] font-medium text-background transition hover:bg-slate-800 active:scale-[0.98]"
                >
                  Browse {totalRoles.toLocaleString()} roles <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </Magnet>
              <Link
                href="/login?next=/home"
                className="inline-flex items-center rounded-full px-6 py-3 text-[15px] font-medium text-slate-950 ring-1 ring-slate-300 transition hover:bg-surface hover:ring-slate-400 active:scale-[0.98]"
              >
                Start free
              </Link>
            </div>
            <div className="mt-14">
              <AppPreview jobs={latest} />
            </div>
          </section>

          {/* Who is hiring today: real companies from the feed, quiet until hovered. */}
          {topCompanies.length > 0 && (
            <section aria-labelledby="hiring-title" className="frame-rule px-5 py-10 sm:px-10">
              <h2 id="hiring-title" className="text-[15px] font-normal text-slate-600">
                Hiring on Trackr today. {smallerCompanyRoles.toLocaleString()} of the open roles are at startups and mid-size companies.
              </h2>
              <ul className="mt-6 flex flex-wrap gap-x-8 gap-y-4">
                {topCompanies.map((c) => (
                  <li key={c.name} className="flex items-center gap-2 text-[15px] text-slate-700 grayscale transition hover:text-slate-950 hover:grayscale-0">
                    <CompanyLogo name={c.name} domain={c.domain} className="h-6 w-6" />
                    {c.name}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Speed: the one number we can prove, then the roles that just arrived. */}
          <section id="speed" aria-labelledby="speed-title" className="frame-rule grid scroll-mt-16 gap-12 px-5 py-20 sm:px-10 lg:grid-cols-2 lg:gap-16 lg:py-28">
            <div>
              <h2 id="speed-title" className="rise text-4xl font-normal leading-[1.08] text-slate-950 sm:text-5xl">Minutes, not days</h2>
              <p className="rise rise-2 mt-6 max-w-[46ch] text-[17px] leading-relaxed text-slate-700">
                Trackr checks the boards of companies hiring in Canada every 5 minutes and every other board every hour,
                so a role often shows up here before it reaches the internship lists, and drops off when the company takes it down.
              </p>
              <p data-ui className="rise rise-3 mt-12 flex items-baseline gap-4">
                <span className="whitespace-nowrap font-mono text-[clamp(3.5rem,8vw,6.5rem)] leading-none tracking-[-0.04em] text-slate-950">
                  {speedClaim ? formatSeenAfter(pulse.speedMedianMin!) : "5 min"}
                </span>
                <span className="max-w-[20ch] text-[15px] text-slate-600">
                  {speedClaim ? "median from going live to showing up here" : "between checks of a hiring company's board"}
                </span>
              </p>
            </div>
            <div className="min-w-0">
              <ul data-ui className="rise divide-y divide-slate-200 overflow-hidden rounded-xl bg-surface shadow-sm ring-1 ring-slate-200">
                {justPosted.map((job) => (
                  <li key={job.id}>
                    <Link href={`/discover/${job.id}`} className="group flex items-center gap-3 px-4 py-3.5 transition hover:bg-slate-50">
                      <CompanyLogo name={job.company_name} domain={job.company_domain} className="h-8 w-8" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium text-slate-950 group-hover:text-accent">{job.role_title}</span>
                        <span className="block truncate font-mono text-[11.5px] text-slate-500">
                          {job.company_name} · {where(job)}
                          {job.terms.length > 0 && ` · ${job.terms.map(termLabel).join(", ")}`}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[11.5px] text-slate-500">
                        {job.seen_after_min != null ? (
                          <span className="text-accent">seen +{formatSeenAfter(job.seen_after_min)}</span>
                        ) : (
                          now != null && ago(job.posted_at ?? job.created_at, now)
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href="/discover?sort=recent" className="mt-6 inline-flex items-center gap-1.5 text-[15px] font-medium text-slate-950 underline-offset-4 hover:underline">
                Everything posted today <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </section>

          {/* How it works: one stepper, four live mocks. */}
          <section id="how" aria-labelledby="how-title" className="frame-rule scroll-mt-16 pt-20 lg:pt-28">
            <div className="grid gap-6 px-5 pb-12 sm:px-10 lg:grid-cols-2 lg:items-end lg:gap-16">
              <h2 id="how-title" className="rise text-4xl font-normal leading-[1.08] text-slate-950 sm:text-5xl">From posting to offer, in one place</h2>
              <p className="rise rise-2 max-w-[46ch] text-[17px] leading-relaxed text-slate-700">
                Find the role, prepare an honest application, fill the form, and keep track until you hear back. You stay in
                charge of every step.
              </p>
            </div>
            <Stepper jobs={latest} />
          </section>

          <div className="frame-rule">
            <ResumeMatchDemo jobs={latest} />
          </div>

          {/* Pricing: two plans as two fields; the wider one is the one that matters more. */}
          <section aria-labelledby="pricing-title" className="frame-rule grid lg:grid-cols-[5fr_7fr]">
            <h2 id="pricing-title" className="sr-only">Pricing</h2>
            <div className="flex min-h-[56svh] flex-col bg-surface p-6 sm:p-10">
              <h3 className="rise text-5xl font-normal text-slate-950">Free</h3>
              <p className="rise rise-2 mt-4 max-w-[30ch] text-[17px] leading-relaxed text-slate-700">
                The whole feed, skill match on every role, and a board for up to 50 active applications.
              </p>
              <div className="mt-auto flex flex-wrap items-end justify-between gap-6 pt-16">
                <p className="font-mono text-[clamp(4rem,8vw,7rem)] leading-none tracking-[-0.04em] text-slate-950">$0</p>
                <Link
                  href="/login?next=/board"
                  className="rounded-full px-6 py-3 font-medium text-slate-950 ring-1 ring-slate-300 transition hover:bg-slate-950 hover:text-background hover:ring-slate-950"
                >
                  Start free
                </Link>
              </div>
            </div>
            <div className="flex min-h-[56svh] flex-col bg-accent p-6 pt-16 text-accent-ink sm:p-10">
              <h3 className="rise text-5xl font-normal">Pro</h3>
              <p className="rise rise-2 mt-4 max-w-[36ch] text-[17px] leading-relaxed opacity-90">
                Instant alerts when a matching role goes live, AI resume tailoring, cover letters, screener answers, job
                match and interview practice, plus unlimited applications. Try it free for 7 days.
              </p>
              <div className="mt-auto flex flex-wrap items-end justify-between gap-6 pt-16">
                <p className="font-mono text-[clamp(4rem,8vw,7rem)] leading-none tracking-[-0.04em]">
                  $8<span className="ml-3 font-sans text-lg tracking-normal opacity-90">CAD a month, or $29 a term</span>
                </p>
                <Link href="/pricing" className="rounded-full bg-accent-ink px-6 py-3 font-medium text-accent transition hover:opacity-90">
                  See Pro
                </Link>
              </div>
            </div>
          </section>

          <section aria-labelledby="faq-title" className="frame-rule grid gap-10 px-5 py-24 sm:px-10 lg:grid-cols-12">
            <h2 id="faq-title" className="rise text-4xl font-normal leading-tight text-slate-950 lg:col-span-4">Good to know</h2>
            <dl className="text-[16px] leading-[1.6] text-slate-700 lg:col-span-8 lg:columns-2 lg:gap-12">
              {FAQ.map(({ q, a }) => (
                <div key={q} className="rise mb-7 break-inside-avoid">
                  <dt className="font-medium text-slate-950">{q}</dt>
                  <dd className="mt-1.5">{a}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="cta-title" className="grid min-h-[70svh] items-center gap-12 bg-stage px-5 py-20 sm:px-10 lg:grid-cols-12">
            <div className="lg:col-span-6 lg:self-end">
              <h2 id="cta-title" className="rise text-[clamp(3rem,6vw,5.5rem)] font-normal leading-[0.98] tracking-[-0.035em] text-stage-ink">
                Find your co&#8209;op.
              </h2>
              <p className="rise rise-2 mt-6 max-w-[40ch] text-lg text-stage-muted">
                Pick a term and a few words. The feed opens on the roles that match, and you can save any of them to your board.
              </p>
            </div>
            <div className="rise flex lg:col-span-5 lg:col-start-8">
              <SearchDialog totalRoles={totalRoles} />
            </div>
          </section>
        </div>
      </div>
    </MotionConfig>
  );
}
