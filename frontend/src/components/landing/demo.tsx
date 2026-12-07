"use client";

import { motion } from "framer-motion";
import { Check } from "lucide-react";

/** One easing for every landing move. */
export const EASE = [0.22, 1, 0.36, 1] as const;

/** The resume behind every landing demo. Illustrative: a signed-out visitor has no resume of their own. */
export const SAMPLE_SKILLS = new Set(["Python", "TypeScript", "React", "SQL", "PostgreSQL", "Go", "Docker", "C", "Linux", "Git", "AWS"]);

export type SampleRole = {
  id: string;
  company: string;
  domain: string;
  title: string;
  where: string;
  term: string;
  /** As the posting states it; null when it doesn't. */
  pay: string | null;
  /** Minutes since the posting went live when the page loads. */
  mins: number;
  required: string[];
  nice: string[];
  /** The AI fit review's estimate (0–100), as the job page shows it. */
  fit: number;
  /** One resume bullet before and after honest tailoring: same facts, the job's words. */
  before: string;
  after: string;
};

export const SAMPLE_ROLES: SampleRole[] = [
  {
    id: "shopify",
    company: "Shopify",
    domain: "shopify.com",
    title: "Backend Developer Intern",
    where: "Toronto, ON · Remote",
    term: "Summer 2027",
    pay: null,
    mins: 4,
    required: ["Go", "SQL", "PostgreSQL", "Docker", "Ruby"],
    nice: ["AWS", "Kafka"],
    fit: 81,
    before: "Helped make the club website faster. Used Go and PostgreSQL, added indexes, and page loads went from 2.1s to 0.6s.",
    after: "Cut page loads from 2.1s to 0.6s by indexing PostgreSQL queries behind the club site's Go API.",
  },
  {
    id: "wealthsimple",
    company: "Wealthsimple",
    domain: "wealthsimple.com",
    title: "Software Developer Co-op",
    where: "Toronto, ON · Hybrid",
    term: "Fall 2027",
    pay: "$32–38/hr",
    mins: 11,
    required: ["TypeScript", "React", "SQL", "Python"],
    nice: ["GraphQL", "Kotlin"],
    fit: 77,
    before: "Made an expense tracking dashboard in React with TypeScript. It had charts and used a SQL database that I set up.",
    after: "Built a TypeScript and React expense dashboard with live charts, on a SQL schema I designed.",
  },
  {
    id: "rivian-vw",
    company: "Rivian and Volkswagen Group Technologies",
    domain: "rivian.com",
    title: "Embedded Software Intern",
    where: "Vancouver, BC · On-site",
    term: "Fall 2027",
    pay: "$28–34/hr",
    mins: 26,
    required: ["C", "Linux", "Python", "CAN bus"],
    nice: ["Rust", "RTOS"],
    fit: 64,
    before: "Wrote C code on a Linux board for the robotics team, reading sensors, and wrote Python scripts to log the data.",
    after: "Wrote C code to read sensors on an embedded Linux board for the robotics team, with Python tools to log the data.",
  },
  {
    id: "l3harris",
    company: "L3Harris",
    domain: "l3harris.com",
    title: "Software Engineering Intern",
    where: "Montréal, QC · On-site",
    term: "Summer 2027",
    pay: null,
    mins: 48,
    required: ["C++", "Python", "Linux", "Git"],
    nice: ["Qt"],
    fit: 58,
    before: "Did a course project in Python about network packets, tested it on Linux and used Git for version control.",
    after: "Built a Python network-packet analyzer for a course project, tested on Linux and versioned in Git.",
  },
];

/** Trackr's skill match: the share of a job's skills on the resume, required skills counted twice. */
export function skillMatch(role: Pick<SampleRole, "required" | "nice">) {
  const have = (list: string[]) => list.filter((s) => SAMPLE_SKILLS.has(s)).length;
  const req = have(role.required);
  const nice = have(role.nice);
  return {
    req,
    nice,
    percent: Math.round(((2 * req + nice) / (2 * role.required.length + role.nice.length)) * 100),
  };
}

/** Ring colour by score: green is a strong match, amber a fair one, grey the rest. */
export const ringTone = (p: number) => (p >= 75 ? "text-accent" : p >= 60 ? "text-amber-600" : "text-slate-500");

export function MatchRing({ percent, size = 44, stroke = 4, label = true }: { percent: number; size?: number; stroke?: number; label?: boolean }) {
  const r = (size - stroke) / 2;
  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center ${ringTone(percent)}`} style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity=".16" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: percent / 100 }}
          transition={{ duration: 0.9, ease: EASE }}
        />
      </svg>
      {label && (
        <span className="font-mono text-[11px] font-medium tabular-nums text-slate-950" style={{ fontSize: Math.max(10, size / 4.2) }}>
          {percent}
          <span className="text-slate-600">%</span>
        </span>
      )}
    </span>
  );
}

/** A labelled bar that grows on transform only. */
export function ScoreBar({ label, value, max, text, delay = 0 }: { label: string; value: number; max: number; text: string; delay?: number }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[12px]">
        <span className="text-slate-600">{label}</span>
        <span className="font-mono tabular-nums text-slate-950">{text}</span>
      </div>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.08]">
        <motion.div
          className={`h-full origin-left rounded-full ${value / max >= 0.75 ? "bg-accent" : value / max >= 0.6 ? "bg-amber-600" : "bg-slate-500"}`}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: value / max }}
          transition={{ duration: 0.8, delay, ease: EASE }}
        />
      </div>
    </div>
  );
}

/** A skill chip: green with a check when the resume shows it, quiet grey when it doesn't. */
export function SkillChip({ name, have, delay = 0 }: { name: string; have: boolean; delay?: number }) {
  return (
    <motion.li
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.35, delay, ease: EASE }}
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] ${
        have ? "bg-accent/[0.12] text-accent" : "text-slate-500 ring-1 ring-inset ring-white/[0.08]"
      }`}
    >
      {have && <Check className="h-3 w-3" strokeWidth={3} aria-hidden />}
      {name}
      <span className="sr-only">{have ? "(on your resume)" : "(not on your resume)"}</span>
    </motion.li>
  );
}

/** "4m ago" from a starting age, ticking with the page's clock. */
export function ago(mins: number) {
  if (mins < 60) return `${mins}m ago`;
  const h = Math.floor(mins / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}
