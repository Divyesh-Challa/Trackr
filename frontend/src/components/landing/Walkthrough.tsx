"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, FileText } from "lucide-react";
import { CompanyLogo } from "@/components/CompanyLogo";
import { EASE, MatchRing, SAMPLE_ROLES, SAMPLE_SKILLS, SkillChip, skillMatch } from "./demo";

const CHAPTERS = [
  {
    title: "Catch roles before LinkedIn does",
    body: "Trackr reads company job boards directly: hiring companies every 5 minutes, everyone else every hour. New roles land with the time we saw them, and drop off when the company takes them down.",
  },
  {
    title: "Know your real match in a second",
    body: "Every posting is split into required skills and nice-to-haves, then checked against your resume. Required skills count double, so the number means something.",
  },
  {
    title: "Tailor your resume without lying",
    body: "The tailor rewrites your own bullets in the job's words. It can reorder and sharpen; it can't add a tool, a number or a title you don't have. Fit to one page when you need it.",
  },
  {
    title: "Track every stage to the offer",
    body: "Save a role and it joins your board. Move it from Applied to the online assessment, the interview and the offer, with dates, contacts and follow-up nudges along the way.",
  },
];

/** Four chapters on the left; on wide screens one sticky stage on the right shows the active one. */
export function Walkthrough() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    // A chapter is active while it crosses the middle band of the window.
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="grid gap-x-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <ol>
        {CHAPTERS.map((c, i) => (
          <li
            key={c.title}
            ref={(el) => {
              refs.current[i] = el;
            }}
            data-i={i}
            className="flex flex-col justify-center py-10 lg:min-h-[78vh] lg:py-0"
          >
            <div className={`transition-opacity duration-500 lg:max-w-[42ch] ${active === i ? "lg:opacity-100" : "lg:opacity-35"}`}>
              <p className="font-mono text-[12px] tabular-nums text-slate-500">
                <span className={active === i ? "text-accent" : ""}>0{i + 1}</span> / 04
              </p>
              <h3 className="mt-3 text-[26px] font-medium leading-tight tracking-[-0.02em] text-slate-950 sm:text-[30px]">{c.title}</h3>
              <p className="mt-4 text-[16px] leading-relaxed text-slate-600">{c.body}</p>
            </div>
            {/* Phones and tablets: the stage sits under its own chapter. */}
            <div className="mt-8 lg:hidden">
              <Stage step={i} live={active === i} />
            </div>
          </li>
        ))}
      </ol>
      <div className="hidden lg:block">
        <div className="sticky top-[max(5rem,calc(50vh-15rem))]">
          <div className="mb-4 flex gap-1.5" aria-hidden>
            {CHAPTERS.map((c, i) => (
              <span key={c.title} className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                <span
                  className="block h-full origin-left bg-slate-950 transition-transform duration-500"
                  style={{ transform: `scaleX(${i <= active ? 1 : 0})` }}
                />
              </span>
            ))}
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active}
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={{ duration: 0.4, ease: EASE }}
            >
              <Stage step={active} live />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function Stage({ step, live }: { step: number; live: boolean }) {
  return (
    <div aria-hidden className="h-[440px] overflow-hidden rounded-2xl bg-surface p-5 shadow-xl sm:p-6">
      {step === 0 && <Ticker live={live} />}
      {step === 1 && <Match live={live} />}
      {step === 2 && <TailorStudio live={live} />}
      {step === 3 && <Pipeline live={live} />}
    </div>
  );
}

/** Runs `tick` every `ms` while the stage is live and motion is allowed. */
function useTicker(live: boolean, ms: number, tick: () => void) {
  const reduce = useReducedMotion();
  const fn = useRef(tick);
  fn.current = tick;
  useEffect(() => {
    if (!live || reduce) return;
    const id = setInterval(() => fn.current(), ms);
    return () => clearInterval(id);
  }, [live, reduce, ms]);
}

const FEED = [
  { company: "Shopify", domain: "shopify.com", title: "Backend Developer Intern", seen: 4 },
  { company: "Wealthsimple", domain: "wealthsimple.com", title: "Software Developer Co-op", seen: 12 },
  { company: "Cohere", domain: "cohere.com", title: "Machine Learning Intern", seen: 7 },
  { company: "Ciena", domain: "ciena.com", title: "Firmware Co-op", seen: 9 },
  { company: "Clio", domain: "clio.com", title: "Full Stack Developer Co-op", seen: 6 },
  { company: "Kinaxis", domain: "kinaxis.com", title: "Software Developer Intern", seen: 15 },
  { company: "L3Harris", domain: "l3harris.com", title: "Software Engineering Intern", seen: 11 },
];

function Ticker({ live }: { live: boolean }) {
  const [n, setN] = useState(4);
  useTicker(live, 2200, () => setN((x) => x + 1));
  const rows = Array.from({ length: 5 }, (_, k) => ({ key: n - k, ...FEED[(((n - k) % FEED.length) + FEED.length) % FEED.length] }));
  return (
    <div>
      <div className="flex items-center justify-between text-[12px]">
        <span className="flex items-center gap-2 text-slate-600">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60 motion-reduce:animate-none" />
            <span className="relative h-1.5 w-1.5 rounded-full bg-accent" />
          </span>
          Watching company boards
        </span>
        <span className="font-mono tabular-nums text-slate-500">next check in 5 min</span>
      </div>
      <ul className="relative mt-4 space-y-2 [mask-image:linear-gradient(#000_80%,transparent)]">
        <AnimatePresence initial={false}>
          {rows.map((r, i) => (
            <motion.li
              key={r.key}
              layout
              initial={{ opacity: 0, y: -24 }}
              animate={{ opacity: 1 - i * 0.14, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5, ease: EASE }}
              className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-3 ring-1 ring-inset ring-white/[0.06]"
            >
              <CompanyLogo name={r.company} domain={r.domain} className="h-9 w-9" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium text-slate-950">{r.title}</span>
                <span className="block truncate text-[12px] text-slate-500">{r.company}</span>
              </span>
              <span className="shrink-0 rounded-full bg-accent/[0.12] px-2 py-0.5 font-mono text-[11px] tabular-nums text-accent">
                <span className="sm:hidden">+{r.seen}m</span>
                <span className="hidden sm:inline">Seen {r.seen}m after posting</span>
              </span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function Match({ live }: { live: boolean }) {
  const role = SAMPLE_ROLES[1];
  const m = skillMatch(role);
  return (
    <div key={String(live)}>
      <div className="flex items-center gap-3">
        <CompanyLogo name={role.company} domain={role.domain} className="h-10 w-10" />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium text-slate-950">{role.title}</p>
          <p className="truncate text-[12.5px] text-slate-500">{role.company} · {role.where}</p>
        </div>
      </div>
      <div className="mt-7 flex items-center gap-6">
        <MatchRing percent={live ? m.percent : 0} size={120} stroke={8} />
        <div className="space-y-1 text-[13px]">
          <p className="text-slate-950">
            <span className="font-mono tabular-nums">{m.req}/{role.required.length}</span> required skills
          </p>
          <p className="text-slate-600">
            <span className="font-mono tabular-nums">{m.nice}/{role.nice.length}</span> nice-to-haves
          </p>
          <p className="pt-2 text-[12px] text-slate-500">Required skills count double.</p>
        </div>
      </div>
      <p className="mt-7 text-[12px] text-slate-500">Required</p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {role.required.map((s, i) => (
          <SkillChip key={s} name={s} have={SAMPLE_SKILLS.has(s)} delay={0.3 + i * 0.08} />
        ))}
      </ul>
      <p className="mt-4 text-[12px] text-slate-500">Nice to have</p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {role.nice.map((s, i) => (
          <SkillChip key={s} name={s} have={SAMPLE_SKILLS.has(s)} delay={0.6 + i * 0.08} />
        ))}
      </ul>
    </div>
  );
}

function TailorStudio({ live }: { live: boolean }) {
  const [onePage, setOnePage] = useState(false);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!live) return setOnePage(false);
    if (reduce) return setOnePage(true);
    const id = setTimeout(() => setOnePage(true), 1600);
    return () => clearTimeout(id);
  }, [live, reduce]);
  const rows = SAMPLE_ROLES.slice(0, 2);
  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-[13px] font-medium text-slate-950">
          <FileText className="h-4 w-4 text-slate-500" /> Resume · tailored for Shopify
        </p>
        <span className="flex items-center gap-2 text-[12px] text-slate-600">
          Fit to 1 page
          <span className={`relative h-5 w-9 rounded-full transition-colors duration-300 ${onePage ? "bg-accent" : "bg-white/[0.12]"}`}>
            <span
              className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-300"
              style={{ transform: `translateX(${onePage ? 16 : 0}px)` }}
            />
          </span>
        </span>
      </div>
      <div className="mt-5 space-y-4">
        {rows.map((r, i) => (
          <div key={r.id} className="rounded-xl bg-white/[0.03] p-4 ring-1 ring-inset ring-white/[0.06]">
            <motion.p
              initial={{ opacity: 1 }}
              animate={{ opacity: 0.7 }}
              transition={{ duration: 0.4, delay: 0.3 + i * 0.5 }}
              className="text-[13px] leading-relaxed text-slate-500 line-through decoration-rose-600/70"
            >
              {r.before}
            </motion.p>
            <motion.p
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.55 + i * 0.5, ease: EASE }}
              className="mt-2 rounded-md bg-emerald-500/10 px-2 py-1 text-[13px] leading-relaxed text-emerald-700"
            >
              {r.after}
            </motion.p>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between text-[12px]">
        <span className="flex items-center gap-1.5 text-slate-600">
          <Check className="h-3.5 w-3.5 text-accent" strokeWidth={3} /> Nothing invented: every fact is already on your resume
        </span>
        <span className="font-mono tabular-nums text-slate-950">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={String(onePage)} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="inline-block">
              {onePage ? "1 page" : "2 pages"}
            </motion.span>
          </AnimatePresence>
        </span>
      </div>
    </div>
  );
}

const STAGES = ["Applied", "OA", "Interview", "Offer"];

function Pipeline({ live }: { live: boolean }) {
  const reduce = useReducedMotion();
  const [at, setAt] = useState(reduce ? 3 : 0);
  useTicker(live, 1300, () => setAt((x) => (x + 1) % 5));
  const pos = Math.min(at, 3);
  return (
    <div>
      <p className="text-[13px] font-medium text-slate-950">Your board</p>
      <div className="mt-5 grid grid-cols-4 gap-2">
        {STAGES.map((s, i) => (
          <div key={s} className="flex min-h-[300px] flex-col rounded-xl bg-white/[0.02] p-2 ring-1 ring-inset ring-white/[0.05]">
            <p className="flex items-center justify-between gap-1 px-1 pb-2 text-[10.5px] uppercase tracking-[0.06em] text-slate-500 sm:text-[11px]">
              <span className="truncate">{s}</span>
              <span className="hidden font-mono tabular-nums sm:inline">{(i === pos ? 1 : 0) + [3, 1, 1, 0][i]}</span>
            </p>
            {i === pos && (
              <motion.div
                layoutId="pipe-card"
                transition={{ duration: 0.55, ease: EASE }}
                className={`rounded-lg bg-surface p-2.5 shadow-sm ${i === 3 ? "ring-1 ring-accent" : ""}`}
              >
                <CompanyLogo name="Shopify" domain="shopify.com" className="h-6 w-6" />
                <p className="mt-2 text-[11.5px] font-medium leading-snug text-slate-950">Backend Developer Intern</p>
                <p className="text-[10.5px] text-slate-500">Shopify</p>
                {i === 3 && <p className="mt-1.5 text-[10.5px] font-medium text-accent">Offer received</p>}
              </motion.div>
            )}
            {/* Quiet placeholders for the rest of the board. */}
            {Array.from({ length: [3, 1, 1, 0][i] }, (_, k) => (
              <div key={k} className="mt-2 h-[52px] rounded-lg bg-white/[0.03]" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
