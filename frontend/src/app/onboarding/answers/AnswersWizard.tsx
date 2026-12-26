"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { fetchApplicationProfile, fetchProfile, saveApplicationProfile, updateProfile, type ApplicationProfilePatch } from "@/lib/api";
import { inputClass, normalizeUrl } from "@/components/resume/fields";

// The application answers are optional and edited from Profile; first-run setup lives in SetupFlow.
const STEPS = ["Contact", "Work authorization", "Logistics", "Self-identification", "How we help"] as const;
type StepName = (typeof STEPS)[number];

const WHY: Record<StepName, string> = {
  Contact: "Every application asks for these. Answer once and the apply kit fills them in for you.",
  "Work authorization": "Almost every form asks whether you can work in the country and whether you'll need sponsorship. We answer from what you say here, never from a guess.",
  Logistics: "Common screener questions. Your notes are used when a form asks something open-ended.",
  "Self-identification": "Optional and voluntary. Leave anything blank and the kit answers \"Prefer not to say\".",
  "How we help": "You always review and press Submit yourself. This sets how far tailoring may rephrase your bullets.",
};

const COUNTRIES = ["Canada", "United States"] as const;
const BASES = ["Citizen", "Permanent resident", "Study permit", "Work permit (PGWP, open)", "Other"];
const EEO: { key: "gender" | "race_ethnicity" | "indigenous" | "veteran" | "disability"; label: string; options: string[] }[] = [
  { key: "gender", label: "Gender", options: ["Woman", "Man", "Non-binary", "Another gender"] },
  { key: "race_ethnicity", label: "Race / ethnicity", options: ["Black", "East Asian", "South Asian", "Southeast Asian", "Hispanic or Latino", "Middle Eastern or North African", "White", "Two or more", "Another"] },
  { key: "indigenous", label: "Indigenous identity", options: ["First Nations", "Métis", "Inuit", "Not Indigenous"] },
  { key: "veteran", label: "Veteran status", options: ["Veteran", "Not a veteran"] },
  { key: "disability", label: "Disability", options: ["Yes, I have a disability", "No disability"] },
];

type WorkAuth = Record<string, { authorized?: boolean; needs_sponsorship?: boolean; basis?: string }>;

function TextInput(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, id, ...rest } = props;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">{label}</label>
      <input id={id} className={`${inputClass} !py-2.5 !text-base`} {...rest} />
    </div>
  );
}

function Select({ id, label, value, onChange, options }: { id: string; label: string; value: string; onChange: (v: string) => void; options: { v: string; label: string }[] }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} !py-2.5 !text-base`}>
        {options.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
      </select>
    </div>
  );
}

/** Yes / No as two buttons; pressing the pressed one again goes back to "not sure" (null). */
function YesNo({ label, value, onChange }: { label: string; value: boolean | null | undefined; onChange: (v: boolean | undefined) => void }) {
  return (
    <div role="group" aria-label={label} className="space-y-1">
      <span aria-hidden className="block text-sm font-medium text-slate-700">{label}</span>
      <div className="inline-flex overflow-hidden rounded-lg ring-1 ring-slate-900/10">
        {([[true, "Yes"], [false, "No"]] as const).map(([v, text]) => (
          <button
            key={text}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(value === v ? undefined : v)}
            className={`min-w-20 px-5 py-2.5 text-base font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${value === v ? "bg-slate-950 text-slate-50" : "bg-surface text-slate-700 hover:bg-slate-50"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function AnswersWizard({ next }: { next: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: profile } = useQuery({ queryKey: ["profile"], queryFn: fetchProfile });
  const { data: existing, isLoading } = useQuery({ queryKey: ["application-profile"], queryFn: fetchApplicationProfile });

  const [contact, setContact] = useState({ full_name: "", email: "", phone: "", linkedin_url: "", github_url: "", school: "", grad_term: "" });
  const [app, setApp] = useState<ApplicationProfilePatch>({});
  const [workAuth, setWorkAuth] = useState<WorkAuth>({});

  useEffect(() => {
    if (profile)
      setContact({
        full_name: profile.full_name ?? "",
        email: profile.email ?? "",
        phone: profile.phone ?? "",
        linkedin_url: profile.linkedin_url ?? "",
        github_url: profile.github_url ?? "",
        school: profile.school ?? "",
        grad_term: profile.grad_term ?? "",
      });
  }, [profile]);
  useEffect(() => {
    if (existing) {
      setApp(existing);
      setWorkAuth((existing.work_auth as WorkAuth) ?? {});
    }
  }, [existing]);

  const setA = <K extends keyof ApplicationProfilePatch>(k: K, v: ApplicationProfilePatch[K]) => setApp((p) => ({ ...p, [k]: v }));
  const setAuth = (country: string, patch: WorkAuth[string]) =>
    setWorkAuth((w) => ({ ...w, [country]: { ...w[country], ...patch } }));

  /** Saves the current step, then moves on. Every step saves, so leaving halfway keeps the answers. */
  async function advance(by: 1 | -1, finish = false) {
    setSaving(true);
    setError(null);
    try {
      if (STEPS[step] === "Contact") {
        await updateProfile({
          full_name: contact.full_name.trim(),
          email: contact.email.trim() || null,
          phone: contact.phone.trim() || null,
          linkedin_url: contact.linkedin_url.trim() ? normalizeUrl(contact.linkedin_url.trim()) : null,
          github_url: contact.github_url.trim() ? normalizeUrl(contact.github_url.trim()) : null,
          school: contact.school.trim(),
          grad_term: /^[WSF]\d{4}$/.test(contact.grad_term) ? contact.grad_term : null,
        });
      }
      // Contact holds the address, which lives on the application profile.
      await saveApplicationProfile({ ...app, work_auth: workAuth, ...(finish ? { onboarded_at: new Date().toISOString() } : {}) });
      if (finish) {
        await queryClient.invalidateQueries({ queryKey: ["tour"] });
        router.push(next);
        router.refresh();
        return;
      }
      setStep((s) => Math.min(STEPS.length - 1, Math.max(0, s + by)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (isLoading) {
    return (
      <div className="mt-16 flex justify-center text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" />
      </div>
    );
  }

  const name = STEPS[step];
  const last = step === STEPS.length - 1;
  const year = new Date().getFullYear();

  return (
    <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-[1fr_17rem]">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void advance(1, last);
        }}
        className="space-y-5 rounded-xl bg-surface p-6 shadow-sm"
        aria-labelledby="step-title"
      >
        <div className="space-y-2">
          <p className="font-mono text-xs font-medium uppercase tracking-wide text-slate-500">
            Step {step + 1} of {STEPS.length}
          </p>
          <div role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1} className="h-1.5 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-slate-950 transition-[width] duration-slow ease-spring motion-reduce:transition-none" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
          </div>
          <h1 id="step-title" className="font-display text-title text-slate-900">{name}</h1>
        </div>

        {/* Each step after the first rises in on the shared curve; the first renders still. */}
        <div key={step} className={step > 0 ? "rise-in" : undefined}>
        {name === "Contact" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput id="full_name" label="Full name" value={contact.full_name} maxLength={120} autoComplete="name" onChange={(e) => setContact({ ...contact, full_name: e.target.value })} />
            <TextInput id="email" label="Email for applications" type="email" value={contact.email} maxLength={255} autoComplete="email" onChange={(e) => setContact({ ...contact, email: e.target.value })} />
            <TextInput id="phone" label="Phone" type="tel" value={contact.phone} maxLength={40} autoComplete="tel" onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
            <TextInput id="linkedin" label="LinkedIn" value={contact.linkedin_url} maxLength={300} placeholder="linkedin.com/in/you" onChange={(e) => setContact({ ...contact, linkedin_url: e.target.value })} />
            <TextInput id="github" label="GitHub or portfolio" value={contact.github_url} maxLength={300} placeholder="github.com/you" onChange={(e) => setContact({ ...contact, github_url: e.target.value })} />
            <TextInput id="school" label="School" value={contact.school} maxLength={160} onChange={(e) => setContact({ ...contact, school: e.target.value })} />
            <Select
              id="grad_term"
              label="Expected graduation"
              value={contact.grad_term}
              onChange={(v) => setContact({ ...contact, grad_term: v })}
              options={[
                { v: "", label: "Choose…" },
                ...Array.from({ length: 6 }, (_, i) => year - 1 + i).flatMap((y) =>
                  (["W", "S", "F"] as const).map((t) => ({ v: `${t}${y}`, label: `${{ W: "Winter", S: "Summer", F: "Fall" }[t]} ${y}` }))
                ),
              ]}
            />
            <TextInput id="street" label="Street address" value={app.street ?? ""} maxLength={200} autoComplete="street-address" onChange={(e) => setA("street", e.target.value)} />
            <TextInput id="city" label="City" value={app.city ?? ""} maxLength={120} autoComplete="address-level2" onChange={(e) => setA("city", e.target.value)} />
            <TextInput id="region" label="Province / state" value={app.region ?? ""} maxLength={120} autoComplete="address-level1" onChange={(e) => setA("region", e.target.value)} />
            <TextInput id="postal" label="Postal code" value={app.postal_code ?? ""} maxLength={20} autoComplete="postal-code" onChange={(e) => setA("postal_code", e.target.value)} />
          </div>
        )}

        {name === "Work authorization" && (
          <div className="space-y-5">
            {COUNTRIES.map((c) => (
              <fieldset key={c} className="grid gap-4 rounded-xl shadow-sm p-4 sm:grid-cols-3">
                <legend className="px-1 text-sm font-medium text-slate-800">{c}</legend>
                <YesNo label="Legally allowed to work?" value={workAuth[c]?.authorized} onChange={(v) => setAuth(c, { authorized: v })} />
                <YesNo label="Need visa sponsorship?" value={workAuth[c]?.needs_sponsorship} onChange={(v) => setAuth(c, { needs_sponsorship: v })} />
                <Select id={`${c}-basis`} label="On what basis?" value={workAuth[c]?.basis ?? ""} onChange={(v) => setAuth(c, { basis: v || undefined })} options={[{ v: "", label: "—" }, ...BASES.map((b) => ({ v: b, label: b }))]} />
              </fieldset>
            ))}
          </div>
        )}

        {name === "Logistics" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <YesNo label="Willing to relocate?" value={app.willing_to_relocate} onChange={(v) => setA("willing_to_relocate", v ?? null)} />
            <YesNo label="OK with in-person or hybrid work?" value={app.in_person_ok} onChange={(v) => setA("in_person_ok", v ?? null)} />
            <TextInput id="start" label="Earliest start" value={app.earliest_start ?? ""} maxLength={40} placeholder="May 2027" onChange={(e) => setA("earliest_start", e.target.value)} />
            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="notes" className="block text-sm font-medium text-slate-700">Anything else applications should know</label>
              <textarea id="notes" rows={3} maxLength={2000} value={app.notes ?? ""} onChange={(e) => setA("notes", e.target.value)} className={`${inputClass} resize-y`} placeholder="Co-op program, term length, preferred name…" />
            </div>
          </div>
        )}

        {name === "Self-identification" && (
          <div className="grid gap-4 sm:grid-cols-2">
            {EEO.map((q) => (
              <Select
                key={q.key}
                id={q.key}
                label={q.label}
                value={app[q.key] ?? ""}
                onChange={(v) => setA(q.key, v || null)}
                options={[{ v: "", label: "Prefer not to say" }, ...q.options.map((o) => ({ v: o, label: o }))]}
              />
            ))}
          </div>
        )}

        {name === "How we help" && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-800">Resume tailoring</legend>
            {([
              ["off", "Off", "Use my resume as written."],
              ["honest", "Honest (recommended)", "Reorder and reword my bullets in the job's language. Never adds anything I didn't write."],
              ["bold", "Bold", "Rewrite more freely for impact. Still never invents facts, and you review every change."],
            ] as const).map(([v, label, hint]) => (
              <label key={v} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${(app.tailoring ?? "honest") === v ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200"}`}>
                <input type="radio" name="tailoring" value={v} checked={(app.tailoring ?? "honest") === v} onChange={() => setA("tailoring", v)} className="mt-1" />
                <span>
                  <span className="block text-sm font-medium text-slate-900">{label}</span>
                  <span className="block text-sm text-slate-600">{hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

        <p className="font-mono text-xs text-slate-500">
          <kbd>Enter</kbd> to continue · saved when you continue, so leaving halfway keeps your answers
        </p>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <button type="button" onClick={() => advance(-1)} disabled={step === 0 || saving} className="inline-flex items-center gap-1 text-sm font-medium text-slate-600 disabled:invisible">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Back
          </button>
          <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink disabled:opacity-60">
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {last ? "Finish" : "Continue"}
            {!last && <ArrowRight className="h-4 w-4" aria-hidden />}
          </button>
        </div>
      </form>

      <aside aria-label="Why we ask" className="h-fit rounded-xl bg-slate-50 p-5 text-sm text-slate-700 md:sticky md:top-24">
        <p className="font-semibold text-slate-900">Why we ask</p>
        <p className="mt-1.5 leading-relaxed">{WHY[name]}</p>
      </aside>
    </div>
  );
}
