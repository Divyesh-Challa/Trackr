"use client";

import { useLayoutEffect, useRef } from "react";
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

function Row({ r }: { r: Role }) {
  return (
    <li className="flex items-center gap-3 rounded-lg px-3 py-2.5">
      <CompanyLogo name={r.company} domain={r.domain} className="h-9 w-9" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-950">{r.title}</span>
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          <span className="truncate">{r.company}</span>
          <span aria-hidden>·</span>
          <span className="shrink-0 font-mono tabular-nums">{r.mins}m ago</span>
        </span>
      </span>
    </li>
  );
}

export function Find({ b }: { b: number }) {
  const shown = b >= 1;
  const saved = b >= 3;
  return (
    <div className="h-full">
      <p className="px-3 pb-2 text-xs text-slate-500">New for you</p>
      {/* The new row opens its own height (0fr → 1fr), pushing the list down instead of jumping it. */}
      <div className="walk-open" data-open={shown}>
        <div className="overflow-hidden">
          <div className={`walk-fade flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2.5 ${shown ? "" : "walk-fade-off"}`}>
            <CompanyLogo name={NEW.company} domain={NEW.domain} className="h-9 w-9" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-slate-950">{NEW.title}</span>
              <span className="flex items-center gap-1.5 text-xs text-slate-500">
                <span className="truncate">{NEW.company}</span>
                <span aria-hidden>·</span>
                <span className="shrink-0 font-mono tabular-nums">{NEW.mins}m ago</span>
              </span>
              <span className="mt-1 inline-flex items-center gap-1.5 text-xs text-accent">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden /> Seen {NEW.mins} min after posting
              </span>
            </span>
            <span
              data-at="save"
              className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors duration-base ${saved ? "bg-slate-950 text-background" : "text-slate-700 shadow-sm"}`}
            >
              {saved ? "Saved" : "Save"}
            </span>
          </div>
        </div>
      </div>
      <ul className="mt-0.5 space-y-0.5">
        {ROLES.slice(1).map((r) => (
          <Row key={r.id} r={r} />
        ))}
      </ul>
      <p
        data-at="rest"
        className={`walk-fade absolute bottom-4 right-4 flex items-center gap-2 rounded-xl bg-surface px-3 py-2 text-xs text-slate-950 shadow-lg sm:bottom-6 sm:right-6 ${shown ? "" : "walk-fade-off"}`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden /> 1 new match: {NEW.company}
      </p>
    </div>
  );
}

export function Tailor({ b }: { b: number }) {
  const skills = [
    ["Go", true],
    ["SQL", true],
    ["PostgreSQL", true],
    ["Docker", true],
    ["Ruby", false],
  ] as const;
  const scanning = b >= 1;
  const rewritten = b >= 2;
  const used = b >= 3;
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
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-950">
            <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden /> Tailor this bullet
          </p>
          <span data-at="tailor" className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-700 shadow-sm">
            Tailor
          </span>
        </div>
        <div className="relative mt-3 text-sm leading-relaxed">
          <span
            aria-hidden
            className="walk-scan absolute inset-x-0 -top-1.5 h-px origin-left bg-accent"
            style={{ transform: `scaleX(${scanning ? 1 : 0})`, opacity: scanning && !rewritten ? 1 : 0 }}
          />
          <p className={`transition-colors duration-slow ${rewritten ? "text-slate-500 line-through decoration-rose-600/70" : "text-slate-700"}`}>{BEFORE}</p>
          <div className="walk-open" data-open={rewritten}>
            <div className="overflow-hidden">
              <p className={`walk-wipe mt-2 rounded-lg bg-emerald-500/10 px-2 py-1 text-emerald-700 ${rewritten ? "" : "walk-wipe-off"}`}>{AFTER}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <span
              data-at="use"
              className={`walk-fade inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors duration-base ${rewritten ? "" : "walk-fade-off"} ${used ? "bg-slate-950 text-background" : "text-slate-700 shadow-sm"}`}
            >
              {used && <Check className="h-3 w-3" strokeWidth={3} aria-hidden />}
              {used ? "Using it" : "Use this"}
            </span>
            <span className={`walk-fade text-xs text-slate-500 ${used ? "" : "walk-fade-off"}`}>Same facts, the job&apos;s words. Nothing you haven&apos;t done.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Apply({ b }: { b: number }) {
  const filled = b >= 1;
  const sent = b >= 3;
  return (
    <div className="mx-auto max-w-md">
      <div className="flex items-center gap-3">
        <CompanyLogo name={NEW.company} domain={NEW.domain} className="h-8 w-8" />
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-slate-950">Apply for {NEW.title}</p>
        <span data-at="fill" className="shrink-0 rounded-lg bg-accent/[0.12] px-2.5 py-1 text-xs font-medium text-accent">
          Fill with Trackr
        </span>
      </div>
      <dl className="mt-3 space-y-2">
        {FIELDS.map(([label, value], i) => (
          <div key={label}>
            <dt className="text-xs text-slate-600">{label}</dt>
            <dd
              className={`mt-1 flex h-9 items-center gap-2 rounded-lg px-3 text-sm shadow-sm ring-1 ring-inset transition-[box-shadow] duration-slow ${filled ? "ring-accent/40" : "ring-transparent"}`}
              style={{ transitionDelay: filled ? `${i * 120}ms` : "0ms" }}
            >
              <span className={`walk-fade flex min-w-0 flex-1 items-center gap-2 ${filled ? "" : "walk-fade-off"}`} style={{ transitionDelay: filled ? `${i * 120}ms` : "0ms" }}>
                {label === "Résumé" && <FileText className="h-3.5 w-3.5 text-slate-500" aria-hidden />}
                <span className="truncate text-slate-950">{value}</span>
                <span className="ml-auto shrink-0 text-xs text-slate-500">From your profile</span>
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex items-center gap-3">
        <span data-at="submit" className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-background">
          {sent && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />}
          {sent ? "Submitted" : "Submit application"}
        </span>
        <span className="text-xs text-slate-500">You press it. Trackr never does.</span>
      </div>
    </div>
  );
}

export function Track({ b }: { b: number }) {
  const moved = b >= 2;
  const cols = [
    { id: "wishlist", label: "Wishlist", cards: [...(moved ? [] : [NEW]), ROLES[2]] },
    { id: "applied", label: "Applied", cards: [...(moved ? [NEW] : []), ROLES[1]] },
    { id: "interview", label: "Interview", cards: [ROLES[3]] },
  ];
  const box = useRef<HTMLDivElement>(null);
  const prev = useRef<DOMRect | null>(null);
  // FLIP: the Shopify card remounts in its new column, then animates from where it was.
  useLayoutEffect(() => {
    const root = box.current;
    const el = root?.querySelector<HTMLElement>("[data-at=card]");
    if (!root || !el) return;
    const base = root.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const now = new DOMRect(r.left - base.left, r.top - base.top);
    const was = prev.current;
    prev.current = now;
    if (!was || (was.x === now.x && was.y === now.y)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate([{ transform: `translate(${was.x - now.x}px, ${was.y - now.y}px)` }, { transform: "none" }], {
      duration: 700,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    });
  }, [moved]);
  return (
    <div ref={box} className="grid h-full grid-cols-3 gap-2 sm:gap-3">
      {cols.map((c) => (
        <div key={c.id} className="rounded-xl bg-slate-50 p-2">
          <p className="flex items-center justify-between px-1 pb-2 text-xs font-medium uppercase tracking-wide text-slate-500">
            {c.label}
            <span className="font-mono tabular-nums">{c.cards.length}</span>
          </p>
          <ul className="space-y-2">
            {c.cards.map((r) => {
              const isNew = r.id === NEW.id;
              return (
                <li
                  key={r.id}
                  data-at={isNew ? "card" : undefined}
                  className={`relative rounded-lg bg-surface p-2.5 shadow-sm ${isNew && b === 1 ? "z-10 shadow-lg" : ""}`}
                >
                  <span className="flex items-center gap-2">
                    <CompanyLogo name={r.company} domain={r.domain} className="h-6 w-6" />
                    <span className="truncate text-xs text-slate-600">{r.company}</span>
                  </span>
                  <span className="mt-1.5 block text-xs font-medium leading-snug text-slate-950 sm:text-sm">{r.title}</span>
                  {isNew && moved && (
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
