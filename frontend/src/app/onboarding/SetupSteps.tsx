import React from "react";
import { Check, FileSpreadsheet, FileUp, GraduationCap, Hash, Linkedin, Loader2, MessageCircle, MoreHorizontal, Search, Users, type LucideIcon } from "lucide-react";
import type { ParsedResume } from "@/app/actions/resume-import";
import { AiFreeTierNotice } from "@/components/AiFreeTierNotice";
import { inputClass } from "@/components/resume/fields";
import { DISCIPLINES, PROVINCES, termLabel, upcomingTerms } from "@/lib/feed";
import { HEARD_FROM_OPTIONS, WORK_BASES, matchCountLine } from "@/lib/first-win";

export type Read = "idle" | "reading" | "done" | "failed";
export type Check = { full_name: string; school: string; grad_term: string };
export type Wants = { terms: string[]; disciplines: string[]; provinces: string[] };

/** The open roles the answers so far leave, updated as each one changes, so a student sees every answer do something. */
export function MatchCount({ count, picked }: { count: number | undefined; picked: boolean }) {
  return (
    <p role="status" aria-label="Matching roles" className="min-h-5 text-sm font-medium text-slate-800">
      {count === undefined ? "" : matchCountLine(count, picked)}
    </p>
  );
}

const HEARD_ICONS: Record<(typeof HEARD_FROM_OPTIONS)[number]["v"], LucideIcon> = {
  friend: Users,
  school: GraduationCap,
  linkedin: Linkedin,
  social: Hash,
  community: MessageCircle,
  search: Search,
  other: MoreHorizontal,
};

const chip = (on: boolean) =>
  `cursor-pointer rounded-xl border px-3 py-1.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40 ${on ? "border-slate-950 bg-slate-950 text-slate-50" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`;

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function Chips({ legend, options, picked, onChange }: { legend: string; options: { v: string; label: string }[]; picked: string[]; onChange: (next: string[]) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-slate-700">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.v} className={chip(picked.includes(o.v))}>
            <input type="checkbox" className="sr-only" checked={picked.includes(o.v)} onChange={() => onChange(toggle(picked, o.v))} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ResumeStep({ unavailable, file, read, readError, freeTier, onPick }: { unavailable: boolean; file: File | null; read: Read; readError: string | null; freeTier: boolean | undefined; onPick: (f: File | null) => void }) {
  if (unavailable) {
    return (
      <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
        Reading your resume isn&apos;t available right now. Continue and add it later on the Resume page.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => document.getElementById("resume-file")?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) onPick(dropped);
        }}
        className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 py-12 text-center text-sm text-slate-600 hover:border-slate-500 focus-visible:border-slate-500 focus-visible:outline-none"
      >
        <FileUp className="h-6 w-6 text-slate-500" aria-hidden />
        {file ? <span className="font-medium text-slate-900">{file.name}</span> : "Drop your resume here, or choose a PDF (up to 4 MB)"}
      </button>
      <input id="resume-file" type="file" accept="application/pdf" className="sr-only" tabIndex={-1} aria-label="Resume PDF" onChange={(e) => onPick(e.target.files?.[0] ?? null)} />
      {read === "reading" && (
        <p role="status" className="flex items-center gap-2 text-sm text-slate-700">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Reading your resume. You can keep going while we do.
        </p>
      )}
      {read === "done" && (
        <p role="status" className="flex items-center gap-2 text-sm text-emerald-700"><Check className="h-4 w-4" aria-hidden /> Read your resume.</p>
      )}
      {read === "failed" && readError && <p role="alert" className="text-sm text-red-700">{readError} You can continue without it.</p>}
      {freeTier && <AiFreeTierNotice />}
    </div>
  );
}

export type CsvState = { status: "idle" | "importing" | "done" | "failed"; message: string | null };

/** Optional, beside the resume: applications a student already tracks in a spreadsheet come over before they start. */
export function CsvImport({ state, onPick }: { state: CsvState; onPick: (f: File) => void }) {
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-slate-800">
        <FileSpreadsheet className="h-4 w-4 text-slate-500" aria-hidden /> Already tracking applications in a spreadsheet?
      </p>
      <p className="text-sm text-slate-600">Import a CSV with a company and a role column and they land on your board. Optional.</p>
      <input id="csv-file" type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} aria-label="Applications CSV" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />
      <button
        type="button"
        disabled={state.status === "importing" || state.status === "done"}
        onClick={() => document.getElementById("csv-file")?.click()}
        className="rounded-lg shadow-sm bg-surface px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
      >
        Import CSV
      </button>
      {state.status === "importing" && (
        <p role="status" className="flex items-center gap-2 text-sm text-slate-700"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Importing…</p>
      )}
      {state.status === "done" && state.message && (
        <p role="status" className="flex items-center gap-2 text-sm text-emerald-700"><Check className="h-4 w-4" aria-hidden /> {state.message}</p>
      )}
      {state.status === "failed" && state.message && <p role="alert" className="text-sm text-red-700">{state.message}</p>}
    </div>
  );
}

export function HeardStep({ reading, heard, onPick }: { reading: boolean; heard: string; onPick: (v: string) => void }) {
  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">How did you hear about Trackr?</legend>
      {reading && (
        <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Still reading your resume.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {HEARD_FROM_OPTIONS.map(({ v, label }) => {
          const Icon = HEARD_ICONS[v];
          return (
            <label key={v} className={`flex cursor-pointer flex-col items-start gap-2 rounded-xl border p-3.5 text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40 ${heard === v ? "border-slate-950 bg-slate-950 text-slate-50" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
              <input type="radio" name="heard" value={v} checked={heard === v} onChange={() => onPick(v)} className="sr-only" />
              <Icon className="h-5 w-5" aria-hidden />
              {label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const year = new Date().getFullYear();
const GRAD_OPTIONS = Array.from({ length: 6 }, (_, i) => year - 1 + i).flatMap((y) =>
  (["W", "S", "F"] as const).map((t) => ({ v: `${t}${y}`, label: `${{ W: "Winter", S: "Summer", F: "Fall" }[t]} ${y}` }))
);

export function CheckStep({ reading, parsed, readError, onRetry, check, onChange }: { reading: boolean; parsed: ParsedResume | null; readError: string | null; onRetry: (() => void) | null; check: Check; onChange: (c: Check) => void }) {
  const education = parsed?.entries.find((e) => e.section === "education");
  return (
    <div className="space-y-4">
      {reading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-slate-700">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Still reading your resume. This takes a few seconds.
        </p>
      ) : parsed ? (
        <p className="text-sm text-slate-700">
          We read {parsed.entries.length} {parsed.entries.length === 1 ? "entry" : "entries"}
          {education ? ` including ${education.title}${education.organization ? ` at ${education.organization}` : ""}` : ""}. The rest is saved to your Resume page.
        </p>
      ) : readError ? (
        <div role="alert" className="space-y-2 text-sm text-slate-700">
          <p>{readError} You can fill these in yourself.</p>
          {onRetry && <button type="button" onClick={onRetry} className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-900 hover:bg-slate-50">Try again</button>}
        </div>
      ) : (
        <p className="text-sm text-slate-700">We didn&apos;t read a resume, so fill these in yourself.</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="full_name" className="block text-sm font-medium text-slate-700">Full name</label>
          <input id="full_name" className={`${inputClass} !py-2.5 !text-base`} value={check.full_name} maxLength={120} autoComplete="name" onChange={(e) => onChange({ ...check, full_name: e.target.value })} />
        </div>
        <div className="space-y-1">
          <label htmlFor="school" className="block text-sm font-medium text-slate-700">School</label>
          <input id="school" className={`${inputClass} !py-2.5 !text-base`} value={check.school} maxLength={160} onChange={(e) => onChange({ ...check, school: e.target.value })} />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <label htmlFor="grad_term" className="block text-sm font-medium text-slate-700">Expected graduation</label>
          <select id="grad_term" value={check.grad_term} onChange={(e) => onChange({ ...check, grad_term: e.target.value })} className={`${inputClass} !py-2.5 !text-base`}>
            <option value="">Choose…</option>
            {GRAD_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
          </select>
        </div>
      </div>
    </div>
  );
}

export function WantsStep({ wants, onChange }: { wants: Wants; onChange: (w: Wants) => void }) {
  return (
    <div className="space-y-5">
      <Chips legend="Terms" options={upcomingTerms().map((t) => ({ v: t, label: termLabel(t) }))} picked={wants.terms} onChange={(terms) => onChange({ ...wants, terms })} />
      <Chips legend="Fields" options={DISCIPLINES.map((d) => ({ v: d.code, label: d.label }))} picked={wants.disciplines} onChange={(disciplines) => onChange({ ...wants, disciplines })} />
      <Chips legend="Where" options={PROVINCES.map((p) => ({ v: p.code, label: p.label }))} picked={wants.provinces} onChange={(provinces) => onChange({ ...wants, provinces })} />
    </div>
  );
}

export function WorkStep({ basis, eligibleOnly, onBasis, onEligible }: { basis: string; eligibleOnly: boolean; onBasis: (b: string) => void; onEligible: (v: boolean) => void }) {
  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-800">Your work authorization in Canada</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {WORK_BASES.map((b) => (
            <label key={b} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40 ${basis === b ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 hover:bg-slate-50"}`}>
              <input type="radio" name="basis" value={b} checked={basis === b} onChange={() => onBasis(b)} />
              {b}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex items-start gap-3 text-sm text-slate-700">
        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={eligibleOnly} onChange={(e) => onEligible(e.target.checked)} />
        <span>Only show roles I&apos;m eligible for. Leaves out postings that need citizenship, permanent residency or a security clearance.</span>
      </label>
    </div>
  );
}
