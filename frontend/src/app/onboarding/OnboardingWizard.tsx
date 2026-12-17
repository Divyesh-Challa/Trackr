"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, FileUp, GraduationCap, Hash, Linkedin, Loader2, MessageCircle, MoreHorizontal, Search, Users, type LucideIcon } from "lucide-react";
import { tailorOneBullet } from "@/app/actions/ai";
import { parseResumePdf, saveParsedResume, type ParsedResume } from "@/app/actions/resume-import";
import { useAiStatus } from "@/lib/use-ai-status";
import { fetchApplicationProfile, fetchProfile, saveApplicationProfile, setHeardFrom, updateProfile, type ApplicationProfilePatch } from "@/lib/api";
import { AiFreeTierNotice } from "@/components/AiFreeTierNotice";
import { inputClass, normalizeUrl } from "@/components/resume/fields";
import AlertsSection from "@/components/AlertsSection";
import { DISCIPLINES, PROVINCES, feedSearchParams, parseFeedParams, queryFeed, termLabel, upcomingTerms } from "@/lib/feed";
import { createClient } from "@/lib/supabase/client";
import { createApplication } from "@/lib/api";
import { logEvent } from "@/lib/events";
import { FIRST_WIN_STEPS, HEARD_FROM_OPTIONS, TRIAL_PRICE_LINE, TRIAL_VALUE_LINE, WATERLOO_EARNINGS_URL, firstWinSteps, topMatches, type OnboardingVariant } from "@/lib/first-win";
import { applicationIdForJob } from "@/lib/data/first-win";
import { MatchPill } from "@/components/MatchBadge";
import { trackInput } from "@/app/discover/JobDetail";

// First run asks only for what powers the feed; the application answers are optional, from Profile.
const START_STEPS = ["Resume", "Alerts", "How you found us"] as const;
const ANSWER_STEPS = ["Contact", "Work authorization", "Logistics", "Self-identification", "How we help"] as const;
type StepName = (typeof START_STEPS)[number] | (typeof ANSWER_STEPS)[number] | (typeof FIRST_WIN_STEPS)[number];

const WHY: Record<StepName, string> = {
  Resume: "Your resume drives job matches, tailoring and the apply kit. We read it once and you can edit everything after.",
  Alerts: "New roles that match these reach you first: ranked higher in your feed, in your daily digest and as instant alerts.",
  Matches: "Open roles from your feed that fit your resume best. Save one to your board and it's tracked from here.",
  Tailor: "One bullet from your resume, rewritten for the role you saved. It only rephrases what you wrote and never adds anything.",
  "Trial card": "Everything here works without paying. Pro adds more AI tools and unlimited tracking.",
  "How you found us": "Optional. It tells us which channels are worth our time. Nothing else uses it and you can skip it.",
  Contact: "Every application asks for these. Answer once and the apply kit fills them in for you.",
  "Work authorization": "Almost every form asks whether you can work in the country and whether you'll need sponsorship. We answer from what you say here, never from a guess.",
  Logistics: "Common screener questions. Your notes are used when a form asks something open-ended.",
  "Self-identification": "Optional and voluntary. Leave anything blank and the kit answers \"Prefer not to say\".",
  "How we help": "You always review and press Submit yourself. This sets how far tailoring may rephrase your bullets.",
};

const HEARD_ICONS: Record<(typeof HEARD_FROM_OPTIONS)[number]["v"], LucideIcon> = {
  friend: Users,
  school: GraduationCap,
  linkedin: Linkedin,
  social: Hash,
  community: MessageCircle,
  search: Search,
  other: MoreHorizontal,
};
const HEARD = HEARD_FROM_OPTIONS.map((o) => ({ ...o, icon: HEARD_ICONS[o.v] }));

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

export default function OnboardingWizard({ next, answers, firstWin = false }: { next: string; answers: boolean; firstWin?: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [heard, setHeard] = useState("");
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: profile } = useQuery({ queryKey: ["profile"], queryFn: fetchProfile });
  const { data: existing, isLoading } = useQuery({ queryKey: ["application-profile"], queryFn: fetchApplicationProfile });
  const aiStatus = useAiStatus();
  const ai = aiStatus.data;
  const variant: OnboardingVariant = firstWin ? "first_win" : "control";
  const trialForm = useRef<HTMLFormElement>(null);

  const [contact, setContact] = useState({ full_name: "", email: "", phone: "", linkedin_url: "", github_url: "", school: "", grad_term: "" });
  const [app, setApp] = useState<ApplicationProfilePatch>({});
  const [workAuth, setWorkAuth] = useState<WorkAuth>({});
  const [targets, setTargets] = useState({ roles: "", provinces: [] as string[] });
  const [feed, setFeed] = useState({ disciplines: [] as string[], terms: [] as string[] });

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
    if (profile) setTargets({ roles: profile.target_roles.join(", "), provinces: profile.target_provinces });
    if (profile?.feed_defaults) {
      const f = parseFeedParams(Object.fromEntries(new URLSearchParams(profile.feed_defaults)));
      setFeed({ disciplines: f.disciplines, terms: f.terms });
    }
  }, [profile]);
  useEffect(() => {
    if (existing) {
      setApp(existing);
      setWorkAuth((existing.work_auth as WorkAuth) ?? {});
    }
  }, [existing]);

  // Resume step
  const [file, setFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parsed, setParsed] = useState<ParsedResume | null>(null);
  const [replace, setReplace] = useState(false);
  const [imported, setImported] = useState<number | null>(null);

  // First-win: Tailor and match scores need AI on and a resume that has been read.
  const aiOn = Boolean(ai?.enabled && ai.allowed);
  // Bullets, not parsed entries: an entry with no bullets gives Tailor nothing to rewrite. Resume's Continue waits for this to refresh.
  const resumeRead = (ai?.bulletCount ?? 0) > 0;
  const scored = firstWin && aiOn && resumeRead;
  const STEPS: readonly StepName[] = answers ? ANSWER_STEPS : firstWin ? firstWinSteps(scored) : START_STEPS;

  const [saved, setSaved] = useState<{ jobId: string; applicationId: string; title: string; company: string }[]>([]);
  const [tailored, setTailored] = useState<Awaited<ReturnType<typeof tailorOneBullet>> | null>(null);
  const onMatches = firstWin && !answers && STEPS[step] === "Matches";
  const matches = useQuery({
    queryKey: ["first-win-matches", scored, profile?.feed_defaults ?? ""],
    enabled: onMatches && Boolean(profile),
    queryFn: async () => {
      const filters = parseFeedParams(Object.fromEntries(new URLSearchParams(profile?.feed_defaults ?? "")));
      const { jobs } = await queryFeed(createClient(), { ...filters, page: 1, hidden: false, sort: scored ? "match" : "recommended" });
      return scored ? topMatches(jobs, 3) : jobs.slice(0, 3);
    },
  });
  const saveRole = useMutation({
    mutationFn: async (job: NonNullable<typeof matches.data>[number]) => {
      let applicationId: string;
      try {
        applicationId = (await createApplication(trackInput(job, "WISHLIST"))).id;
      } catch (e) {
        // Already on the board (a back-and-forth): reuse that row rather than failing.
        if (!(e as Error).message.includes("duplicate key")) throw e;
        const existing = await applicationIdForJob(job.id);
        if (!existing) throw e;
        applicationId = existing;
      }
      return { jobId: job.id, applicationId, title: job.role_title, company: job.company_name };
    },
    onSuccess: (role) => {
      setSaved((prev) => (prev.some((r) => r.jobId === role.jobId) ? prev : [...prev, role]));
      setTailored(null); // Tailor works on the newest saved role, so an earlier rewrite no longer applies
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
    },
  });
  const tailor = useMutation({
    mutationFn: (applicationId: string) => tailorOneBullet(applicationId),
    onSuccess: (result) => {
      setTailored(result);
      void queryClient.invalidateQueries({ queryKey: ["ai-status"] }); // the free allowance just went down
    },
  });
  const tailorTarget = saved[saved.length - 1];

  // One event per step shown; the variant lets the funnel compare both flows.
  // The step list depends on AI status, so nothing is shown (or counted) until it has answered.
  const loading = isLoading || (firstWin && !answers && ai === undefined && !aiStatus.isError);
  const shownStep = answers || loading ? null : STEPS[step];
  useEffect(() => {
    if (!shownStep) return;
    const db = createClient();
    void logEvent(db, "onboarding_step", { step: shownStep, variant });
    if (shownStep === "Trial card") void logEvent(db, "trial_card_step", { step: "viewed" });
  }, [shownStep, variant]);

  const setA = <K extends keyof ApplicationProfilePatch>(k: K, v: ApplicationProfilePatch[K]) => setApp((p) => ({ ...p, [k]: v }));
  const setAuth = (country: string, patch: WorkAuth[string]) =>
    setWorkAuth((w) => ({ ...w, [country]: { ...w[country], ...patch } }));

  async function readResume() {
    if (!file) return;
    setParsing(true);
    setError(null);
    const form = new FormData();
    form.set("file", file);
    const result = await parseResumePdf(form);
    setParsing(false);
    if (result.ok) setParsed(result.data);
    else setError(result.error);
  }

  /** Saves the current step, then moves on. Every step saves, so leaving halfway keeps the answers. */
  async function advance(by: 1 | -1, finish = false, skipHeard = false) {
    setSaving(true);
    setError(null);
    try {
      const name = STEPS[step];
      if (name === "Resume" && parsed && imported == null && by === 1) {
        const r = await saveParsedResume(parsed, replace);
        if (!r.ok) throw new Error(r.error);
        setImported(r.entries);
        await queryClient.invalidateQueries({ queryKey: ["ai-status"] });
      }
      if (name === "Contact") {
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
      if (name === "Alerts") {
        await updateProfile({
          target_roles: targets.roles.split(",").map((r) => r.trim()).filter(Boolean),
          target_provinces: targets.provinces,
          // The feed opens on these; the alerts above keep using roles and provinces.
          feed_defaults:
            feedSearchParams(parseFeedParams({ province: targets.provinces.join(","), discipline: feed.disciplines.join(","), term: feed.terms.join(",") })).toString() || null,
        });
      }
      if (name === "How you found us" && heard && !skipHeard && by === 1) await setHeardFrom(heard);
      const done = finish ? { onboarded_at: new Date().toISOString() } : {};
      // Stamped so retiring the flag later doesn't send first-win students through the tour.
      if (finish && firstWin && !answers) await updateProfile({ toured_at: new Date().toISOString() });
      // Contact holds the address, which lives on the application profile.
      if (answers) await saveApplicationProfile({ ...app, work_auth: workAuth, ...done });
      else if (finish) await saveApplicationProfile(done);
      if (finish) {
        if (!answers) await logEvent(createClient(), "onboarding_done", { variant });
        // The welcome tour waits for this stamp, so re-check it.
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

  /** Leaves the wizard through Stripe: the stamp and events are saved first because the form post replaces the page. */
  async function startTrial() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const db = createClient();
      const now = new Date().toISOString();
      await saveApplicationProfile({ onboarded_at: now });
      await updateProfile({ toured_at: now });
      await logEvent(db, "trial_card_step", { step: "start_trial" });
      await logEvent(db, "onboarding_done", { variant });
      trialForm.current?.submit();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  async function notNow() {
    if (saving) return;
    setSaving(true);
    await logEvent(createClient(), "trial_card_abandoned", { step: "not_now" });
    await advance(1, true);
  }

  async function skipAll() {
    setSaving(true);
    try {
      await saveApplicationProfile({ onboarded_at: new Date().toISOString() });
      if (firstWin) await updateProfile({ toured_at: new Date().toISOString() });
      await queryClient.invalidateQueries({ queryKey: ["tour"] });
      router.push(next);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  if (loading) {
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
        {name === "Resume" && (
          <div className="space-y-4">
            {imported != null ? (
              <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                <Check className="h-4 w-4" aria-hidden /> Saved {imported} {imported === 1 ? "entry" : "entries"} to your resume.
              </p>
            ) : parsed ? (
              <div className="space-y-3">
                <p className="text-sm text-slate-700">
                  Here&apos;s what we read. You can fix anything later on the Resume page.
                </p>
                <ul className="max-h-72 space-y-2 overflow-y-auto rounded-xl shadow-sm p-3 text-sm">
                  {parsed.entries.map((e, i) => (
                    <li key={i}>
                      <span className="font-medium text-slate-900">{e.title}</span>
                      {e.organization && <span className="text-slate-600">, {e.organization}</span>}
                      <span className="text-slate-500"> · {e.section}{e.bullets.length ? ` · ${e.bullets.length} bullets` : ""}</span>
                    </li>
                  ))}
                  {parsed.skills.map((s, i) => (
                    <li key={`s${i}`} className="text-slate-700">
                      <span className="font-medium">{s.heading || "Skills"}:</span> {s.content}
                    </li>
                  ))}
                </ul>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                  Replace what&apos;s already on my Resume page
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                <label
                  htmlFor="resume-file"
                  className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-600 hover:border-slate-500"
                >
                  <FileUp className="h-6 w-6 text-slate-500" aria-hidden />
                  {file ? <span className="font-medium text-slate-900">{file.name}</span> : "Choose your resume (PDF, up to 4 MB)"}
                </label>
                <input id="resume-file" type="file" accept="application/pdf" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                {ai?.allowed === false || ai?.enabled === false ? (
                  <p className="text-sm text-slate-600">Resume reading isn&apos;t available right now. Skip this and add your resume on the Resume page.</p>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={readResume}
                      disabled={!file || parsing}
                      className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                    >
                      {parsing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                      {parsing ? "Reading your resume…" : "Read my resume"}
                    </button>
                    {ai?.freeTier && <AiFreeTierNotice />}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {name === "Alerts" && (
          <div className="space-y-5">
            <TextInput id="target_roles" label="Roles you want" value={targets.roles} maxLength={300} placeholder="Software engineering, Data, Hardware" onChange={(e) => setTargets({ ...targets, roles: e.target.value })} />
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-700">Where</legend>
              <div className="flex flex-wrap gap-2">
                {PROVINCES.map((p) => {
                  const on = targets.provinces.includes(p.code);
                  return (
                    <label key={p.code} className={`cursor-pointer rounded-xl border px-3 py-1.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40 ${on ? "border-slate-950 bg-slate-950 text-slate-50" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}>
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={on}
                        onChange={() => setTargets({ ...targets, provinces: on ? targets.provinces.filter((c) => c !== p.code) : [...targets.provinces, p.code] })}
                      />
                      {p.label}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {(
              [
                { key: "disciplines", legend: "Fields", options: DISCIPLINES.map((d) => ({ v: d.code, label: d.label })) },
                { key: "terms", legend: "Terms", options: upcomingTerms().map((t) => ({ v: t, label: termLabel(t) })) },
              ] as const
            ).map((g) => (
              <fieldset key={g.key} className="space-y-2">
                <legend className="text-sm font-medium text-slate-700">{g.legend}</legend>
                <div className="flex flex-wrap gap-2">
                  {g.options.map((o) => {
                    const on = feed[g.key].includes(o.v);
                    return (
                      <label key={o.v} className={`cursor-pointer rounded-xl border px-3 py-1.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40 ${on ? "border-slate-950 bg-slate-950 text-slate-50" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}>
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={on}
                          onChange={() => setFeed({ ...feed, [g.key]: on ? feed[g.key].filter((v) => v !== o.v) : [...feed[g.key], o.v] })}
                        />
                        {o.label}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            <p className="text-sm text-slate-600">Your feed opens with these. Change them any time with &ldquo;Make this my default&rdquo; on the feed.</p>
            <AlertsSection />
            <p className="text-sm text-slate-600">
              Application answers (address, work authorization and so on) are optional. Add them any time from Profile so the apply kit can fill forms for you.
            </p>
          </div>
        )}

        {name === "Matches" && (
          <div className="space-y-3">
            {matches.isLoading || !profile ? (
              <p className="flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Finding roles…</p>
            ) : matches.isError ? (
              <p role="alert" className="text-sm text-red-700">Couldn&apos;t load roles. Continue and find them in the feed.</p>
            ) : !matches.data?.length ? (
              <p className="text-sm text-slate-600">No open roles right now. Your feed will fill as new ones arrive.</p>
            ) : (
              <>
                <p className="text-sm text-slate-700">
                  {scored ? "The open roles that fit your resume best:" : "Open roles from your feed. Match scores appear once your resume is read:"}
                </p>
                <ul className="divide-y divide-slate-100 rounded-xl shadow-sm" aria-label="Top matches">
                  {matches.data.map((job) => {
                    const done = saved.some((r) => r.jobId === job.id);
                    return (
                      <li key={job.id} className="flex items-center gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-900">{job.role_title}</p>
                          <p className="truncate text-sm text-slate-600">{job.company_name}</p>
                        </div>
                        {scored && job.match_percent != null && <MatchPill percent={job.match_percent} />}
                        {done ? (
                          <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700"><Check className="h-4 w-4" aria-hidden /> Saved</span>
                        ) : (
                          <button
                            type="button"
                            disabled={saveRole.isPending}
                            onClick={() => saveRole.mutate(job)}
                            aria-label={`Save ${job.role_title} at ${job.company_name} to board`}
                            className="whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium shadow-sm hover:bg-slate-50 disabled:opacity-60"
                          >
                            Save to board
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {saveRole.isError && <p role="alert" className="text-sm text-red-700">{saveRole.error.message}</p>}
                <p className="text-sm text-slate-600">Saved roles land in your board&apos;s wishlist.</p>
              </>
            )}
          </div>
        )}

        {name === "Tailor" && (
          <div className="space-y-3">
            {!tailorTarget ? (
              <p className="text-sm text-slate-700">Save a role on the Matches step and we&apos;ll tailor one of your bullets to it. You can also skip this.</p>
            ) : (
              <>
                <p className="text-sm text-slate-700">
                  For <span className="font-medium text-slate-900">{tailorTarget.title}</span> at {tailorTarget.company}. This uses one of your free tailors this month.
                </p>
                {tailored?.ok ? (
                  <div className="space-y-2 rounded-xl shadow-sm p-4 text-sm">
                    <div>
                      <p className="font-mono text-xs uppercase tracking-wide text-slate-500">Your bullet</p>
                      <p data-testid="tailor-source" className="mt-1 text-slate-800">{tailored.data.source.content}</p>
                    </div>
                    <div>
                      <p className="font-mono text-xs uppercase tracking-wide text-slate-500">Tailored</p>
                      <p data-testid="tailor-rewrite" className="mt-1 font-medium text-slate-900">{tailored.data.text}</p>
                    </div>
                    <p className="text-slate-600">
                      {tailored.data.reverted ? "The rewrite added a detail you didn't write, so we kept your wording." : tailored.data.why}
                    </p>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => tailor.mutate(tailorTarget.applicationId)}
                      disabled={tailor.isPending}
                      className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                    >
                      {tailor.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                      {tailor.isPending ? "Tailoring…" : "Tailor one bullet"}
                    </button>
                    {tailored && !tailored.ok && <p role="alert" className="text-sm text-red-700">{tailored.error}</p>}
                    {tailor.isError && <p role="alert" className="text-sm text-red-700">Couldn&apos;t tailor that bullet. Try again or continue.</p>}
                    {ai?.freeTier && <AiFreeTierNotice />}
                  </>
                )}
              </>
            )}
          </div>
        )}

        {name === "Trial card" && (
          <div className="space-y-3 rounded-xl border-2 border-slate-950 p-5">
            <p className="text-base text-slate-900">
              <span className="font-semibold">{TRIAL_PRICE_LINE}</span> {TRIAL_VALUE_LINE}
            </p>
            <a href={WATERLOO_EARNINGS_URL} target="_blank" rel="noreferrer" className="inline-block text-sm text-slate-700 underline underline-offset-2">
              Waterloo&apos;s average co-op earnings
            </a>
            <p className="text-sm text-slate-600">Free for 7 days. A card is needed to start; you&apos;re charged only if you keep Pro after the trial, and you can cancel any time before.</p>
          </div>
        )}

        {name === "How you found us" && (
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-slate-800">How did you hear about Trackr?</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {HEARD.map(({ v, label, icon: Icon }) => (
                <label key={v} className={`flex cursor-pointer flex-col items-start gap-2 rounded-xl border p-3.5 text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40 ${heard === v ? "border-slate-950 bg-slate-950 text-slate-50" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
                  <input type="radio" name="heard" value={v} checked={heard === v} onChange={() => setHeard(v)} className="sr-only" />
                  <Icon className="h-5 w-5" aria-hidden />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        )}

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
          <div className="flex items-center gap-3">
            {name === "Trial card" && (
              <button type="button" onClick={notNow} disabled={saving} className="whitespace-nowrap px-2 py-2.5 text-sm text-slate-500 underline-offset-2 hover:underline">
                Not now
              </button>
            )}
            {name === "How you found us" && (
              <button type="button" onClick={() => advance(1, true, true)} disabled={saving} className="whitespace-nowrap px-2 py-2.5 text-sm text-slate-500 underline-offset-2 hover:underline">
                Skip
              </button>
            )}
            {step === 0 && !answers && (
              <button type="button" onClick={skipAll} disabled={saving} className="whitespace-nowrap px-2 py-2.5 text-sm text-slate-500 underline-offset-2 hover:underline">
                Skip setup for now
              </button>
            )}
            {name === "Trial card" ? (
              <button type="button" onClick={startTrial} disabled={saving} className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink disabled:opacity-60">
                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                Start 7-day free trial
              </button>
            ) : (
              <button type="submit" disabled={saving || parsing} className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink disabled:opacity-60">
                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                {last ? "Finish" : name === "Resume" && parsed && imported == null ? "Save and continue" : "Continue"}
                {!last && <ArrowRight className="h-4 w-4" aria-hidden />}
              </button>
            )}
          </div>
        </div>
      </form>

      <aside aria-label="Why we ask" className="h-fit rounded-xl bg-slate-50 p-5 text-sm text-slate-700 md:sticky md:top-24">
        <p className="font-semibold text-slate-900">Why we ask</p>
        <p className="mt-1.5 leading-relaxed">{WHY[name]}</p>
      </aside>
      {/* Outside the wizard form (forms can't nest): the Start button saves first, then posts this. */}
      <form ref={trialForm} action="/api/billing/checkout" method="post" hidden>
        <input type="hidden" name="plan" value="term" />
      </form>
    </div>
  );
}
