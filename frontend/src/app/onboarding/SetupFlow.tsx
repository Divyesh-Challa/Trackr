"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { tailorOneBullet } from "@/app/actions/ai";
import { parseResumePdf, saveParsedResume, type ParsedResume } from "@/app/actions/resume-import";
import { useAiStatus } from "@/lib/use-ai-status";
import { createApplication, fetchApplicationProfile, fetchProfile, saveApplicationProfile, setHeardFrom, updateProfile } from "@/lib/api";
import { parseFeedParams, queryFeed } from "@/lib/feed";
import { createClient } from "@/lib/supabase/client";
import { logEvent } from "@/lib/events";
import {
  ONBOARDING_VARIANT,
  gradTermFromDate,
  hidesCitizenOnlyByDefault,
  mergeFeedDefaults,
  setupSteps,
  type SetupStep,
} from "@/lib/first-win";
import { getDigestOptIn, setDigestOptIn } from "@/lib/data/digest";
import { applicationIdForJob } from "@/lib/data/first-win";
import { trackInput } from "@/lib/track-input";
import { CheckStep, HeardStep, ResumeStep, WantsStep, WorkStep, type Read } from "./SetupSteps";
import { MatchesStep, TailorStep, TrialStep, type SavedRole } from "./SetupResults";

const MAX_PDF_BYTES = 4_000_000;

const TITLES: Record<SetupStep, string> = {
  Resume: "Start with your resume",
  "How you heard about Trackr": "How did you hear about Trackr?",
  "Check what we read": "Check what we read",
  "What you want": "What you want",
  "Where you can work": "Where you can work",
  Matches: "Your top matches",
  Tailor: "Tailor one bullet",
  "Trial card": "Try Pro free",
};

const WHY: Record<SetupStep, string> = {
  Resume: "Your resume drives job matches, tailoring and the apply kit. We read it once and you can edit everything after.",
  "How you heard about Trackr": "Optional. It tells us which channels are worth our time. Nothing else uses it.",
  "Check what we read": "Fix anything we got wrong. These three fields drive which roles fit your graduation date.",
  "What you want": "Your feed opens on these, and the morning email lists new roles in these provinces, fields and terms.",
  "Where you can work": "Some postings are only open to citizens or permanent residents. We can leave those out of your feed.",
  Matches: "Open roles from your feed that fit best. Save one to your board and it's tracked from here.",
  Tailor: "One bullet from your resume, rewritten for the role you saved. It only rephrases what you wrote and never adds anything.",
  "Trial card": "Everything here works without paying. Pro adds more AI tools and unlimited tracking.",
};

const ghost = "whitespace-nowrap px-2 py-2.5 text-sm text-slate-500 underline-offset-2 hover:underline disabled:opacity-50";

/** The full-screen first-run setup: its own wordmark, progress and Log out, with no app header or site footer around it. */
export default function SetupFlow({ next }: { next: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const aiStatus = useAiStatus();
  const ai = aiStatus.data;
  const { data: profile } = useQuery({ queryKey: ["profile"], queryFn: fetchProfile });
  const { data: existing } = useQuery({ queryKey: ["application-profile"], queryFn: fetchApplicationProfile });
  const trialForm = useRef<HTMLFormElement>(null);

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Resume: reading starts the moment a PDF is chosen and carries on while later steps are answered.
  const [file, setFile] = useState<File | null>(null);
  const [read, setRead] = useState<Read>("idle");
  const [parsed, setParsed] = useState<ParsedResume | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const readToken = useRef(0);
  const resumeStored = useRef(false);

  const [heard, setHeard] = useState("");
  const [check, setCheck] = useState({ full_name: "", school: "", grad_term: "" });
  const [wants, setWants] = useState({ terms: [] as string[], disciplines: [] as string[], provinces: [] as string[], digest: false });
  const [basis, setBasis] = useState("");
  const [eligibleOnly, setEligibleOnly] = useState(false);
  // The saved feed defaults, kept here so each step merges into what the last one wrote instead of a stale query result.
  const feedDefaults = useRef<string | null>(null);

  const hydrated = useRef({ profile: false, existing: false, digest: false });
  useEffect(() => {
    if (!profile || hydrated.current.profile) return;
    hydrated.current.profile = true;
    feedDefaults.current = profile.feed_defaults ?? null;
    const f = parseFeedParams(Object.fromEntries(new URLSearchParams(profile.feed_defaults ?? "")));
    setCheck((c) => ({ full_name: c.full_name || profile.full_name || "", school: c.school || profile.school || "", grad_term: c.grad_term || profile.grad_term || "" }));
    setWants((w) => ({ ...w, terms: f.terms, disciplines: f.disciplines, provinces: profile.target_provinces.length ? profile.target_provinces : f.provinces }));
    setEligibleOnly(f.eligibleOnly);
  }, [profile]);
  useEffect(() => {
    if (!existing || hydrated.current.existing) return;
    hydrated.current.existing = true;
    const canada = ((existing.work_auth as Record<string, { basis?: string }> | null) ?? {}).Canada;
    if (canada?.basis) setBasis(canada.basis);
  }, [existing]);
  useEffect(() => {
    if (hydrated.current.digest) return;
    hydrated.current.digest = true;
    void getDigestOptIn().then(({ data }) => setWants((w) => ({ ...w, digest: Boolean(data?.digest_opt_in) })));
  }, []);

  // Tailor needs AI on and a saved resume with bullets. A read still in flight counts so Step n of N doesn't change under the student; a failed read drops it.
  const aiOn = Boolean(ai?.enabled && ai.allowed);
  const resumeSaved = (ai?.bulletCount ?? 0) > 0;
  const canTailor = aiOn && (resumeSaved || read === "reading");
  const scored = aiOn && resumeSaved;
  const STEPS = setupSteps(canTailor);
  const name = STEPS[Math.min(step, STEPS.length - 1)];
  const last = step === STEPS.length - 1;
  const resumeUnavailable = ai !== undefined && !aiOn;
  const loading = ai === undefined && !aiStatus.isError;

  async function startReading(picked: File | null) {
    const token = ++readToken.current;
    setFile(picked);
    setParsed(null);
    setReadError(null);
    if (!picked) return setRead("idle");
    if (picked.size > MAX_PDF_BYTES) {
      setRead("failed");
      return setReadError("That PDF is over 4 MB. Export a smaller copy and try again.");
    }
    setRead("reading");
    const form = new FormData();
    form.set("file", picked);
    let result: Awaited<ReturnType<typeof parseResumePdf>>;
    try {
      result = await parseResumePdf(form);
    } catch {
      result = { ok: false, error: "We couldn't read that file. Continue and add your resume on the Resume page." };
    }
    if (token !== readToken.current) return; // a newer file replaced this one
    // Saved as soon as it is read, so Skip, Enter or a slow read can't discard it; a second file replaces the first one saved.
    // Marked before the round trip, so a second file dropped meanwhile replaces this one instead of adding to it.
    const replace = resumeStored.current;
    if (result.ok) resumeStored.current = true;
    const stored = result.ok ? await saveParsedResume(result.data, replace) : null;
    if (token !== readToken.current) return;
    if (result.ok && stored && !stored.ok) result = { ok: false, error: stored.error };
    if (result.ok) {
      await queryClient.invalidateQueries({ queryKey: ["ai-status"] });
      setParsed(result.data);
      setRead("done");
      const education = result.data.entries.find((e) => e.section === "education");
      setCheck((c) => ({
        full_name: c.full_name || result.data.contact.full_name.trim(),
        school: c.school || education?.organization.trim() || "",
        grad_term: c.grad_term || gradTermFromDate(education?.end_date ?? "") || gradTermFromDate(education?.details ?? "") || "",
      }));
    } else {
      setRead("failed");
      setReadError(result.error);
    }
  }

  const [saved, setSaved] = useState<SavedRole[]>([]);
  const [tailored, setTailored] = useState<Awaited<ReturnType<typeof tailorOneBullet>> | null>(null);
  const matches = useQuery({
    queryKey: ["setup-matches", scored, feedDefaults.current ?? "", profile?.feed_defaults ?? ""],
    enabled: name === "Matches" && Boolean(profile),
    queryFn: async () => {
      const filters = parseFeedParams(Object.fromEntries(new URLSearchParams(feedDefaults.current ?? "")));
      const sort = scored ? "match" : "recommended";
      const { jobs } = await queryFeed(createClient(), { ...filters, page: 1, hidden: false, sort });
      if (jobs.length) return { jobs: jobs.slice(0, 3), widened: false };
      // Narrow picks can match nothing; a saved role is the point of this step, so fall back to the whole feed and say so.
      const all = await queryFeed(createClient(), { ...parseFeedParams({}), page: 1, hidden: false, sort });
      return { jobs: all.jobs.slice(0, 3), widened: all.jobs.length > 0 };
    },
  });
  const saveRole = useMutation({
    mutationFn: async (job: NonNullable<typeof matches.data>["jobs"][number]) => {
      let applicationId: string;
      try {
        applicationId = (await createApplication(trackInput(job, "WISHLIST"))).id;
      } catch (e) {
        // Already on the board (a back-and-forth): reuse that row rather than failing.
        if (!(e as Error).message.includes("duplicate key")) throw e;
        const found = await applicationIdForJob(job.id);
        if (!found) throw e;
        applicationId = found;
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

  // One event per step shown; nothing is counted until AI status has answered because it decides whether Tailor exists.
  const shownStep = loading ? null : name;
  useEffect(() => {
    if (!shownStep) return;
    const db = createClient();
    void logEvent(db, "onboarding_step", { step: shownStep, variant: ONBOARDING_VARIANT });
    if (shownStep === "Trial card") void logEvent(db, "trial_card_step", { step: "viewed" });
  }, [shownStep]);

  /** Writes what the step collected. Every Continue saves, so leaving halfway keeps the answers. */
  async function persist(which: SetupStep) {
    if (which === "How you heard about Trackr" && heard) await setHeardFrom(heard);
    if (which === "Check what we read") {
      await updateProfile({
        full_name: check.full_name.trim(),
        school: check.school.trim(),
        grad_term: /^[WSF]\d{4}$/.test(check.grad_term) ? check.grad_term : null,
      });
    }
    if (which === "What you want") {
      feedDefaults.current = mergeFeedDefaults(feedDefaults.current, { provinces: wants.provinces, disciplines: wants.disciplines, terms: wants.terms });
      await updateProfile({ target_provinces: wants.provinces, feed_defaults: feedDefaults.current });
      const { error: digestError } = await setDigestOptIn(wants.digest);
      if (digestError) throw new Error("Couldn't save the morning email choice. Try again.");
    }
    if (which === "Where you can work") {
      if (basis) {
        const auth = ((existing?.work_auth as Record<string, Record<string, unknown>> | null) ?? {});
        // Citizens and permanent residents are authorized without sponsorship; for permits we only record the basis rather than guess the rest.
        const citizenLike = basis === "Citizen" || basis === "Permanent resident";
        await saveApplicationProfile({
          work_auth: { ...auth, Canada: { ...auth.Canada, basis, ...(citizenLike ? { authorized: true, needs_sponsorship: false } : {}) } },
        });
      }
      feedDefaults.current = mergeFeedDefaults(feedDefaults.current, { eligibleOnly }); await updateProfile({ feed_defaults: feedDefaults.current });
    }
    if (which === "How you heard about Trackr" || which === "Check what we read" || which === "What you want" || which === "Where you can work") {
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
    }
  }

  async function leave() {
    const now = new Date().toISOString();
    await saveApplicationProfile({ onboarded_at: now });
    // New students no longer get the welcome tour, so finishing or skipping setup stamps it seen.
    await updateProfile({ toured_at: now });
    await queryClient.invalidateQueries({ queryKey: ["tour"] });
  }

  async function advance(by: 1 | -1, { save = true }: { save?: boolean } = {}) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      if (by === 1 && save) await persist(name);
      if (by === 1 && last) {
        await leave();
        await logEvent(createClient(), "onboarding_done", { variant: ONBOARDING_VARIANT });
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

  /** Leaves the setup through Stripe: the stamps and events are saved first because the form post replaces the page. */
  async function startTrial() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await leave();
      await logEvent(createClient(), "trial_card_step", { step: "start_trial" });
      await logEvent(createClient(), "onboarding_done", { variant: ONBOARDING_VARIANT });
      trialForm.current?.submit();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  async function notNow() {
    if (saving) return;
    await logEvent(createClient(), "trial_card_abandoned", { step: "not_now" });
    await advance(1, { save: false });
  }

  async function skipSetup() {
    if (saving) return;
    setSaving(true);
    try {
      await leave();
      router.push(next);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  // Enter continues only when nothing has focus. Elsewhere the focused control keeps its own Enter, and the trial card
  // and a resume still being read never advance by key: Start would open checkout, and Looks right is disabled.
  const continueRef = useRef<() => void>(() => {});
  continueRef.current = () => {
    if (name === "Trial card" || checkBlocked) return;
    void advance(1);
  };
  const onKey = useCallback((e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.defaultPrevented) return;
    if (e.target !== document.body) return;
    continueRef.current();
  }, []);
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onKey]);

  const reading = read === "reading";
  const checkBlocked = name === "Check what we read" && reading;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-slate-200 bg-surface">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-4 px-4 sm:px-6">
          <span className="font-wordmark text-lg font-semibold text-slate-900">trackr</span>
          <p className="ml-auto font-mono text-xs font-medium uppercase tracking-wide text-slate-500">
            Step {Math.min(step + 1, STEPS.length)} of {STEPS.length}
          </p>
          <form action="/auth/signout" method="post">
            <button type="submit" className="text-sm font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline">Log out</button>
          </form>
        </div>
        <div role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={Math.min(step + 1, STEPS.length)} className="h-1 bg-slate-200">
          <div className="h-full bg-slate-950 transition-[width] duration-slow ease-spring motion-reduce:transition-none" style={{ width: `${(Math.min(step + 1, STEPS.length) / STEPS.length) * 100}%` }} />
        </div>
      </header>

      {loading ? (
        <div className="mt-16 flex justify-center text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" />
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            continueRef.current();
          }}
          aria-labelledby="step-title"
          className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 sm:px-6"
        >
          <div key={name} className="flex-1 space-y-6 py-8 rise-in">
            <div className="space-y-2">
              <h1 id="step-title" className="font-display text-title text-slate-900">{TITLES[name]}</h1>
              <p className="max-w-xl text-sm leading-relaxed text-slate-600">{WHY[name]}</p>
            </div>

            {name === "Resume" && <ResumeStep unavailable={resumeUnavailable} file={file} read={read} readError={readError} freeTier={ai?.freeTier} onPick={(f) => void startReading(f)} />}
            {name === "How you heard about Trackr" && <HeardStep reading={reading} heard={heard} onPick={setHeard} />}
            {name === "Check what we read" && <CheckStep reading={reading} parsed={parsed} check={check} onChange={setCheck} />}
            {name === "What you want" && <WantsStep wants={wants} onChange={setWants} />}
            {name === "Where you can work" && (
              <WorkStep
                basis={basis}
                eligibleOnly={eligibleOnly}
                onBasis={(b) => {
                  setBasis(b);
                  setEligibleOnly(hidesCitizenOnlyByDefault(b));
                }}
                onEligible={setEligibleOnly}
              />
            )}
            {name === "Matches" && (
              <MatchesStep
                jobs={matches.data?.jobs}
                widened={matches.data?.widened ?? false}
                loading={matches.isLoading || !profile}
                failed={matches.isError}
                scored={scored}
                saved={saved}
                saving={saveRole.isPending}
                saveError={saveRole.isError ? saveRole.error.message : null}
                onSave={(job) => saveRole.mutate(job)}
              />
            )}
            {name === "Tailor" && (
              <TailorStep target={tailorTarget} tailored={tailored} pending={tailor.isPending} failed={tailor.isError} freeTier={ai?.freeTier} onTailor={(id) => tailor.mutate(id)} />
            )}
            {name === "Trial card" && <TrialStep />}

            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          </div>

          <div className="sticky bottom-0 -mx-4 flex items-center justify-between gap-3 border-t border-slate-200 bg-background px-4 py-4 sm:-mx-6 sm:px-6">
            <button type="button" onClick={() => void advance(-1)} disabled={step === 0 || saving} className="inline-flex items-center gap-1 text-sm font-medium text-slate-600 disabled:invisible">
              <ArrowLeft className="h-4 w-4" aria-hidden /> Back
            </button>
            <p className="hidden font-mono text-xs text-slate-500 md:block"><kbd>Enter</kbd> to continue · saved at every step</p>
            <div className="flex items-center gap-3">
              {step === 0 && (
                <button type="button" onClick={() => void skipSetup()} disabled={saving} className={ghost}>
                  Skip setup for now
                </button>
              )}
              {name === "Trial card" ? (
                <button type="button" onClick={notNow} disabled={saving} className={ghost}>
                  Not now
                </button>
              ) : (
                <button type="button" onClick={() => void advance(1, { save: false })} disabled={saving} className={ghost}>
                  Skip
                </button>
              )}
              {name === "Trial card" ? (
                <button key="start-trial" type="button" onClick={startTrial} disabled={saving} className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink disabled:opacity-60">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                  Start 7-day free trial
                </button>
              ) : (
                <button type="submit" disabled={saving || checkBlocked} className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink disabled:opacity-60">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                  {name === "Check what we read" ? "Looks right" : "Continue"}
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
          </div>
        </form>
      )}

      {/* Outside the setup form (forms can't nest): Start saves first, then posts this. */}
      <form ref={trialForm} action="/api/billing/checkout" method="post" hidden>
        <input type="hidden" name="plan" value="term" />
      </form>
    </div>
  );
}
