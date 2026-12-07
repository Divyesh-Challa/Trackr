"use client";

import { useEffect, useState } from "react";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { CompanyLogo } from "@/components/CompanyLogo";
import { formatSeenAfter } from "@/lib/speed";
import { termLabel } from "@/lib/feed";
import { springs } from "@/lib/motion-tokens";
import type { DiscoveredJob } from "@/types";

const where = (job: DiscoveredJob) => job.city || job.locations[0] || "Canada";
const STEP_MS = 7000;

const STEPS = [
  {
    id: "find",
    label: "Find",
    title: "Roles from the company's own board",
    body: "Trackr reads the job boards of companies hiring in Canada every 5 minutes and the rest every hour. Pay and eligibility show only when the posting states them, and the whole feed is free.",
  },
  {
    id: "prep",
    label: "Prep",
    title: "Tailoring that stays true",
    body: "Scout rewrites your resume bullets toward the posting using only what you've actually done. It rewords and reorders; it never adds a skill or a number you didn't give it.",
  },
  {
    id: "apply",
    label: "Apply",
    title: "Forms filled. You press Submit.",
    body: "The extension fills Greenhouse, Lever and Ashby forms from your profile and apply kit, and attaches your resume. Everywhere else it hands you copy-ready answers. Trackr never submits for you.",
  },
  {
    id: "track",
    label: "Track",
    title: "Every role, to the offer",
    body: "Save a role in one click and drag it through your board. Trackr keeps a receipt of what you sent and nudges you before deadlines and when it's time to follow up.",
  },
] as const;
type StepId = (typeof STEPS)[number]["id"];

/** Find: today's real roles, newest first, with the speed fact when we measured it. */
function FindMock({ jobs }: { jobs: DiscoveredJob[] }) {
  return (
    <ul className="divide-y divide-slate-200">
      {jobs.slice(0, 5).map((job, i) => (
        <li key={job.id} className="step-row flex items-center gap-3 px-4 py-3" style={{ animationDelay: `${i * 90}ms` }}>
          <CompanyLogo name={job.company_name} domain={job.company_domain} className="h-8 w-8" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-medium text-slate-950">{job.role_title}</p>
            <p className="truncate font-mono text-[11.5px] text-slate-500">
              {job.company_name} · {where(job)}
              {job.terms.length > 0 && ` · ${termLabel(job.terms[0])}`}
            </p>
          </div>
          {job.seen_after_min != null && (
            <span className="hidden shrink-0 font-mono text-[11.5px] text-accent sm:block">+{formatSeenAfter(job.seen_after_min)}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Prep: an honest rewrite of one bullet (demo text, marketing mock). */
function PrepMock({ company }: { company: string }) {
  return (
    <div className="space-y-4 p-5 text-[14px] leading-relaxed">
      <p className="font-mono text-[11.5px] text-slate-500">resume.pdf · tailored for {company}</p>
      <p className="step-row text-slate-500 line-through decoration-rose-500/70">
        Worked on a dashboard for the operations team using React.
      </p>
      <p className="step-row rounded-lg bg-blue-50 px-3 py-2 text-slate-950" style={{ animationDelay: "500ms" }}>
        Built a React and TypeScript dashboard that the 12-person operations team uses daily, backed by a Node.js API.
        <span className="caret ml-0.5 inline-block h-4 w-px translate-y-0.5 bg-slate-950" aria-hidden />
      </p>
      <p className="step-row flex items-center gap-2 font-mono text-[11.5px] text-accent" style={{ animationDelay: "900ms" }}>
        Every fact above is already on your resume.
      </p>
    </div>
  );
}

const FIELDS = [
  ["First name", "Alex"],
  ["Email", "alex@example.com"],
  ["Legally authorized to work in Canada?", "Yes"],
  ["Resume", "alex-resume.pdf"],
] as const;

/** Apply: fields fill one after another, and the Submit button stays the visitor's. */
function ApplyMock() {
  return (
    <div className="p-5">
      {FIELDS.map(([label, value], i) => (
        <div key={label} className="mb-3">
          <p className="text-[12.5px] text-slate-600">{label}</p>
          <p className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-surface px-3 py-2 text-[14px] text-slate-950">
            <span className="step-fill truncate" style={{ animationDelay: `${300 + i * 450}ms` }}>{value}</span>
            <span className="step-fill shrink-0 font-mono text-[10.5px] text-accent" style={{ animationDelay: `${300 + i * 450}ms` }}>
              filled
            </span>
          </p>
        </div>
      ))}
      <p className="mt-4 rounded-full bg-slate-950 px-4 py-2.5 text-center text-sm font-medium text-background">Submit application</p>
      <p className="mt-2 text-center text-xs text-slate-500">This one&apos;s yours to press.</p>
    </div>
  );
}

const LANES = [
  { id: "WISHLIST", title: "Wishlist", note: "Deadline in 6 days" },
  { id: "APPLIED", title: "Applied", note: "Receipt saved" },
  { id: "INTERVIEWING", title: "Interviewing", note: "Thursday, 2:30" },
  { id: "OFFER", title: "Offer", note: "Offer received" },
] as const;

/** Track: one card walks the board while this step is showing. */
function TrackMock({ jobs, playing }: { jobs: DiscoveredJob[]; playing: boolean }) {
  const [lane, setLane] = useState(0);
  useEffect(() => {
    if (!playing) return;
    setLane(0);
    const id = setInterval(() => setLane((l) => Math.min(l + 1, LANES.length - 1)), 1500);
    return () => clearInterval(id);
  }, [playing]);
  const [traveller, ...rest] = jobs;
  if (!traveller) return null;
  const resting = [rest.slice(0, 2), rest.slice(2, 3), rest.slice(3, 4), []];
  return (
    <LayoutGroup id="track-mock">
      <div className="grid grid-cols-4 gap-2 p-3 sm:p-4">
        {LANES.map((l, i) => (
          <div key={l.id} className="min-w-0 rounded-lg bg-slate-100 p-1.5">
            <p className="mb-2 truncate px-1 text-[11px] font-medium text-slate-600">{l.title}</p>
            <div className="space-y-1.5">
              {lane === i && (
                <motion.div layoutId="traveller" transition={springs.glide} className="rounded-md bg-slate-950 p-2 text-background">
                  <p className="truncate text-[11px] opacity-75">{traveller.company_name}</p>
                  <p className="line-clamp-2 text-[12px] font-medium leading-snug">{traveller.role_title}</p>
                  <p className="mt-1 truncate font-mono text-[10px] opacity-75">{l.note}</p>
                </motion.div>
              )}
              {resting[i].map((j) => (
                <motion.div key={j.id} layout transition={springs.glide} className="rounded-md bg-surface p-2 shadow-sm">
                  <p className="truncate text-[11px] text-slate-500">{j.company_name}</p>
                  <p className="line-clamp-2 text-[12px] font-medium leading-snug text-slate-950">{j.role_title}</p>
                </motion.div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </LayoutGroup>
  );
}

/** Find → Prep → Apply → Track: auto-advances, pauses while the visitor is on it, and any step can be picked. */
export function Stepper({ jobs }: { jobs: DiscoveredJob[] }) {
  const reduce = useReducedMotion();
  const [step, setStep] = useState<StepId>("find");
  const [paused, setPaused] = useState(false);
  const auto = !reduce && !paused;

  useEffect(() => {
    if (!auto) return;
    const id = setTimeout(() => {
      const i = STEPS.findIndex((s) => s.id === step);
      setStep(STEPS[(i + 1) % STEPS.length].id);
    }, STEP_MS);
    return () => clearTimeout(id);
  }, [auto, step]);

  const current = STEPS.find((s) => s.id === step)!;
  return (
    <div onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div role="tablist" aria-label="How Trackr works" className="grid grid-cols-4 border-y border-slate-200">
        {STEPS.map((s, i) => {
          const on = s.id === step;
          return (
            <button
              key={s.id}
              role="tab"
              id={`step-${s.id}`}
              aria-selected={on}
              aria-controls="step-panel"
              onClick={() => setStep(s.id)}
              className={`relative px-3 py-4 text-left transition-colors sm:px-6 ${i > 0 ? "border-l border-slate-200" : ""} ${on ? "text-slate-950" : "text-slate-500 hover:text-slate-950"}`}
            >
              <span className="block font-mono text-[11.5px]">0{i + 1}</span>
              <span className="mt-1 block text-[15px] font-medium sm:text-lg">{s.label}</span>
              <span aria-hidden className="absolute inset-x-0 -bottom-px h-0.5 overflow-hidden">
                {on && (
                  <span
                    key={`${s.id}-${auto}`}
                    className={`block h-full origin-left bg-accent ${auto ? "step-progress" : ""}`}
                    style={{ animationDuration: `${STEP_MS}ms` }}
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div id="step-panel" role="tabpanel" aria-labelledby={`step-${step}`} className="grid gap-10 px-5 py-12 sm:px-10 lg:grid-cols-[5fr_7fr] lg:gap-16 lg:py-16">
        <div key={`copy-${step}`} className="step-row">
          <h3 className="text-3xl font-normal leading-[1.1] text-slate-950 sm:text-4xl">{current.title}</h3>
          <p className="mt-5 max-w-[46ch] text-[17px] leading-relaxed text-slate-700">{current.body}</p>
        </div>
        <div key={`mock-${step}`} aria-hidden inert className="min-h-[300px] select-none overflow-hidden rounded-xl bg-surface shadow-sm ring-1 ring-slate-200">
          {step === "find" && <FindMock jobs={jobs} />}
          {step === "prep" && <PrepMock company={jobs[0]?.company_name ?? "the company"} />}
          {step === "apply" && <ApplyMock />}
          {step === "track" && <TrackMock jobs={jobs.slice(0, 5)} playing={!reduce} />}
        </div>
      </div>
    </div>
  );
}
