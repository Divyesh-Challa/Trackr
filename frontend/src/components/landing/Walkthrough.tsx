"use client";

import { useEffect, useRef, useState } from "react";
import { Check, FileText, Sparkles } from "lucide-react";
import { CompanyLogo } from "@/components/CompanyLogo";

/** Sample data for the landing mock only; the signed-in app only ever shows real rows. */
const ROLES = [
  { id: "shopify", company: "Shopify", domain: "shopify.com", title: "Backend Developer Intern", mins: 4 },
  { id: "wealthsimple", company: "Wealthsimple", domain: "wealthsimple.com", title: "Software Developer Co-op", mins: 11 },
  { id: "rivian", company: "Rivian and Volkswagen Group Technologies", domain: "rivian.com", title: "Embedded Software Intern", mins: 26 },
  { id: "l3harris", company: "L3Harris", domain: "l3harris.com", title: "Software Engineering Intern", mins: 48 },
] as const;
type Role = (typeof ROLES)[number];
const NEW = ROLES[0];

const BEFORE = "Helped make the club website faster. Used Go and PostgreSQL, added indexes, and page loads went from 2.1s to 0.6s.";
const AFTER = "Cut page loads from 2.1s to 0.6s by indexing PostgreSQL queries behind the club site's Go API.";
const FIELDS = [
  ["Full name", "Alex Chen"],
  ["Email", "alex.chen@example.ca"],
  ["Legally allowed to work in Canada?", "Yes"],
  ["Résumé", "alex-chen-shopify.pdf"],
] as const;

export const STEPS = [
  { id: "find", label: "Find", title: "A role goes live. You see it minutes later.", path: "feed" },
  { id: "tailor", label: "Tailor", title: "Your own bullets, in the job's words.", path: "resume" },
  { id: "apply", label: "Apply", title: "The form fills from your profile. You press Submit.", path: "apply" },
  { id: "track", label: "Track", title: "The card moves to Applied by itself.", path: "tracker" },
] as const;

/** Beats per step: 0 is the still opening frame, LAST the finished one; the step holds a little after LAST. */
const LAST = 4;
const BEAT_MS = 900;
const HOLD = 2;

/** Staged walkthrough of one student's loop. Plays while visible, holds a step on hover or focus, static under reduced motion. */
export function Walkthrough() {
  const [step, setStep] = useState(0);
  const [beat, setBeat] = useState(0);
  const [still, setStill] = useState(false);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setStill(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    if (ref.current) io.observe(ref.current);
    return () => {
      mq.removeEventListener("change", sync);
      io.disconnect();
    };
  }, []);

  // Hover or focus holds the current step: its beats still finish, it just doesn't move on.
  const running = !still && visible && !(paused && beat >= LAST);
  const playing = running && !paused;
  useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => {
      if (beat < LAST + HOLD) return setBeat(beat + 1);
      setStep((s) => (s + 1) % STEPS.length);
      setBeat(0);
    }, BEAT_MS);
    return () => clearTimeout(id);
  }, [running, beat]);

  const b = still ? LAST : beat;
  const s = STEPS[step];

  return (
    <div
      ref={ref}
      id="how"
      className="scroll-mt-20"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setPaused(false)}
    >
      <div className="glow overflow-hidden rounded-xl bg-surface text-left shadow-xl">
        <div className="flex h-10 items-center gap-3 border-b border-slate-200 px-4">
          <span className="flex gap-1.5" aria-hidden>
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-2.5 w-2.5 rounded-full bg-slate-200" />
            ))}
          </span>
          <span className="font-mono text-xs text-slate-500">trackr / {s.path}</span>
          <span className="ml-auto text-xs text-slate-500">Sample data</span>
        </div>
        <div role="tabpanel" id="walk-panel" aria-labelledby={`walk-${s.id}`} className="relative h-[26rem] overflow-hidden p-4 sm:p-6">
          {s.id === "find" && <Find b={b} />}
          {s.id === "tailor" && <Tailor b={b} />}
          {s.id === "apply" && <Apply b={b} />}
          {s.id === "track" && <Track b={b} />}
        </div>
      </div>

      <div role="tablist" aria-label="How it works" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STEPS.map((t, i) => {
          const on = i === step;
          return (
            <button
              key={t.id}
              id={`walk-${t.id}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="walk-panel"
              onClick={() => {
                setStep(i);
                setBeat(0);
              }}
              className={`press relative flex flex-col justify-start overflow-hidden rounded-lg px-3 py-3 text-left transition-colors ${on ? "bg-surface shadow-sm" : "hover:bg-slate-100"}`}
            >
              <span className={`block text-sm font-medium ${on ? "text-slate-950" : "text-slate-600"}`}>
                <span className="mr-2 font-mono text-xs tabular-nums text-slate-500">{i + 1}</span>
                {t.label}
              </span>
              <span className="mt-1 hidden text-xs leading-snug text-slate-600 sm:block">{t.title}</span>
              {on && !still && (
                <span
                  key={step}
                  aria-hidden
                  className="walk-bar absolute inset-x-0 bottom-0 h-0.5 origin-left bg-accent"
                  style={{ animationDuration: `${(LAST + HOLD + 1) * BEAT_MS}ms`, animationPlayState: playing ? "running" : "paused" }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Row({ r, fresh, saved }: { r: Role; fresh?: boolean; saved?: boolean }) {
  return (
    <li className={`flex items-center gap-3 rounded-lg px-3 py-2.5 ${fresh ? "rise-in bg-slate-50" : ""}`}>
      <CompanyLogo name={r.company} domain={r.domain} className="h-9 w-9" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-950">{r.title}</span>
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          <span className="truncate">{r.company}</span>
          <span aria-hidden>·</span>
          <span className="shrink-0 font-mono tabular-nums">{r.mins}m ago</span>
        </span>
        {fresh && (
          <span className="mt-1 inline-flex items-center gap-1.5 text-xs text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden /> Seen {r.mins} min after posting
          </span>
        )}
      </span>
      {fresh && (
        <span
          className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${saved ? "bg-slate-950 text-background" : "text-slate-700 shadow-sm"}`}
        >
          {saved ? "Saved" : "Save"}
        </span>
      )}
    </li>
  );
}

function Find({ b }: { b: number }) {
  return (
    <div className="h-full">
      <p className="px-3 pb-2 text-xs text-slate-500">New for you</p>
      <ul className="space-y-0.5">
        {b >= 1 && <Row r={NEW} fresh saved={b >= 3} />}
        {ROLES.slice(1).map((r) => (
          <Row key={r.id} r={r} />
        ))}
      </ul>
      {b >= 2 && (
        <p className="pop-in absolute bottom-4 right-4 flex items-center gap-2 rounded-xl bg-surface px-3 py-2 text-xs text-slate-950 shadow-lg sm:bottom-6 sm:right-6">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden /> 1 new match: {NEW.company}
        </p>
      )}
    </div>
  );
}

function Tailor({ b }: { b: number }) {
  const skills = [
    ["Go", true],
    ["SQL", true],
    ["PostgreSQL", true],
    ["Docker", true],
    ["Ruby", false],
  ] as const;
  return (
    <div>
      <p className="text-sm text-slate-600">{NEW.company}</p>
      <p className="text-base font-medium text-slate-950">{NEW.title}</p>
      <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Required skills">
        {skills.map(([name, have]) => (
          <li
            key={name}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${have ? "bg-accent/[0.12] text-accent" : "text-slate-500 shadow-sm"}`}
          >
            {have && <Check className="h-3 w-3" strokeWidth={3} aria-hidden />}
            {name}
          </li>
        ))}
      </ul>
      <div className="mt-5 rounded-xl bg-slate-50 p-4">
        <p className="flex items-center gap-1.5 text-xs font-medium text-slate-950">
          <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden /> Tailor this bullet
        </p>
        <div className="relative mt-3 text-sm leading-relaxed">
          <span
            aria-hidden
            className="absolute inset-x-0 -top-1.5 h-px origin-left bg-accent transition-transform duration-slow"
            style={{ transform: `scaleX(${b >= 1 ? 1 : 0})`, opacity: b === 1 ? 1 : 0 }}
          />
          <p className={`transition-colors duration-base ${b >= 2 ? "text-slate-500 line-through decoration-rose-600/70" : "text-slate-700"}`}>{BEFORE}</p>
          {b >= 3 && <p className="rise-in mt-2 rounded-lg bg-emerald-500/10 px-2 py-1 text-emerald-700">{AFTER}</p>}
          {b >= 4 && <p className="fade-in mt-2 text-xs text-slate-500">Same facts, the job&apos;s words. Nothing you haven&apos;t done.</p>}
        </div>
      </div>
    </div>
  );
}

function Apply({ b }: { b: number }) {
  return (
    <div className="mx-auto max-w-md">
      <div className="flex items-center gap-3">
        <CompanyLogo name={NEW.company} domain={NEW.domain} className="h-8 w-8" />
        <p className="text-sm font-medium text-slate-950">Apply for {NEW.title}</p>
      </div>
      <dl className="mt-3 space-y-2">
        {FIELDS.map(([label, value], i) => {
          const filled = b > i;
          return (
            <div key={label}>
              <dt className="text-xs text-slate-600">{label}</dt>
              <dd
                className={`mt-1 flex h-9 items-center gap-2 rounded-lg px-3 text-sm transition-shadow duration-base ${filled ? "shadow-sm ring-1 ring-inset ring-accent/40" : "shadow-sm"}`}
              >
                {filled && (
                  <>
                    {label === "Résumé" && <FileText className="h-3.5 w-3.5 text-slate-500" aria-hidden />}
                    <span className="fade-in truncate text-slate-950">{value}</span>
                    <span className="fade-in ml-auto shrink-0 text-xs text-slate-500">From your profile</span>
                  </>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="mt-4 flex items-center gap-3">
        <span className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-background">Submit application</span>
        <span className="text-xs text-slate-500">You press it. Trackr never does.</span>
      </div>
    </div>
  );
}

function Track({ b }: { b: number }) {
  const moved = b >= 2;
  const cols = [
    { id: "wishlist", label: "Wishlist", cards: [...(moved ? [] : [NEW]), ROLES[2]] },
    { id: "applied", label: "Applied", cards: [...(moved ? [NEW] : []), ROLES[1]] },
    { id: "interview", label: "Interview", cards: [ROLES[3]] },
  ];
  return (
    <div className="grid h-full grid-cols-3 gap-2 sm:gap-3">
      {cols.map((c) => (
        <div key={c.id} className="rounded-xl bg-slate-50 p-2">
          <p className="flex items-center justify-between px-1 pb-2 text-xs font-medium uppercase tracking-wide text-slate-500">
            {c.label}
            <span className="font-mono tabular-nums">{c.cards.length}</span>
          </p>
          <ul className="space-y-2">
            {c.cards.map((r) => {
              const isNew = r.id === NEW.id && moved;
              return (
                <li key={r.id} className={`rounded-lg bg-surface p-2.5 shadow-sm ${isNew ? "rise-in" : ""}`}>
                  <span className="flex items-center gap-2">
                    <CompanyLogo name={r.company} domain={r.domain} className="h-6 w-6" />
                    <span className="truncate text-xs text-slate-600">{r.company}</span>
                  </span>
                  <span className="mt-1.5 block text-xs font-medium leading-snug text-slate-950 sm:text-sm">{r.title}</span>
                  {isNew && b >= 3 && (
                    <span className="fade-in mt-1.5 flex items-center gap-1 text-xs text-accent">
                      <Check className="h-3 w-3" strokeWidth={3} aria-hidden /> Applied today · receipt saved
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
