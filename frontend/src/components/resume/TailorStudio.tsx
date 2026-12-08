"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Download, Loader2, Plus, Sparkles } from "lucide-react";
import { startApplyKit } from "@/app/actions/apply-kit";
import { tailorResume } from "@/app/actions/ai";
import { useResume } from "@/lib/resume-hooks";
import { useAiStatus } from "@/lib/use-ai-status";
import { TAILORING_KEY, type StoredTailoring } from "@/lib/resume";
import { tailorDiff } from "@/lib/tailor-diff";
import { canExclude, changedBulletIds, downloadTailoring, studioModel, type StudioTailor, type StudioView } from "@/lib/tailor-studio";
import ResumePreview from "./ResumePreview";

const SHEET_WIDTH = 8.5 * 96;
const SHEET_HEIGHT = 11 * 96;
const heading = "text-xs font-semibold uppercase tracking-wider text-slate-500";
const primary = "inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-60";
const secondary = "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60";

type Job = { id: string; role: string; company: string; skills: string[] };

/** Scales the true-size sheet to its column, and sizes the frame to the scaled sheet. */
function useFit(deps: unknown[]) {
  const frame = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 0.6, height: SHEET_HEIGHT });
  useLayoutEffect(() => {
    const measure = () => {
      if (!frame.current || !sheet.current) return;
      const scale = Math.min(1, frame.current.clientWidth / SHEET_WIDTH);
      setFit({ scale, height: Math.max(sheet.current.offsetHeight, SHEET_HEIGHT) * scale });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (frame.current) ro.observe(frame.current);
    if (sheet.current) ro.observe(sheet.current);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { frame, sheet, ...fit };
}

export default function TailorStudio({ job, trackedId }: { job: Job; trackedId: string | null }) {
  const router = useRouter();
  const { data, error: loadError } = useResume();
  const { data: status, refetch } = useAiStatus();
  const [view, setView] = useState<StudioView>("original");
  const [tailor, setTailor] = useState<StudioTailor | null>(null);
  const [appId, setAppId] = useState(trackedId);
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const storeKey = `trackr:tailor-studio:${job.id}`;

  // The last tailoring for this role survives a reload, so it doesn't spend another AI use.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storeKey);
      const saved = raw ? (JSON.parse(raw) as StudioTailor) : null;
      if (saved && Array.isArray(saved.bullets)) {
        setTailor(saved);
        setView("tailored");
      }
    } catch {}
  }, [storeKey]);

  const model = useMemo(() => (data ? studioModel(data, tailor, view, excluded) : null), [data, tailor, view, excluded]);
  const changed = useMemo(() => (view === "tailored" ? changedBulletIds(tailor) : new Set<string>()), [view, tailor]);
  const diff = useMemo(() => (tailor ? tailorDiff(tailor) : null), [tailor]);
  const showEmpty = view === "tailored" && !tailor;
  const { frame, sheet, scale, height } = useFit([model, showEmpty]);

  const tailorLeft = status?.remaining.tailor ?? 0;
  const label = `${job.role} at ${job.company}`;

  /** Tracks the role (the AI reads the application's copy of the posting), then tailors. */
  const runTailor = () =>
    start(async () => {
      setError(null);
      let id = appId;
      if (!id) {
        const kit = await startApplyKit(job.id).catch(() => null);
        if (!kit?.ok) return setError(kit?.error ?? "Couldn't add this role to your tracker. Try again.");
        id = kit.applicationId;
        setAppId(id);
      }
      const r = await tailorResume(id).catch(() => ({ ok: false as const, error: "Couldn't reach the AI tools. Try again." }));
      if (r.ok) {
        setTailor(r.data);
        setView("tailored");
        try {
          sessionStorage.setItem(storeKey, JSON.stringify(r.data));
        } catch {}
      } else setError(r.error);
      refetch();
    });

  const track = () =>
    start(async () => {
      setError(null);
      const kit = await startApplyKit(job.id).catch(() => null);
      if (kit?.ok) setAppId(kit.applicationId);
      else setError(kit?.error ?? "Couldn't add this role to your tracker. Try again.");
    });

  const download = () => {
    if (!data) return;
    const stored: StoredTailoring = {
      label: view === "tailored" && tailor ? label : "Original",
      ...downloadTailoring(data, tailor, view, excluded),
      ...(view === "tailored" && tailor ? { matched: tailor.matched_keywords, gaps: tailor.gaps } : {}),
    };
    try {
      sessionStorage.setItem(TAILORING_KEY, JSON.stringify(stored));
    } catch {}
    router.push("/resume?tailored=1");
  };

  const toggle = (id: string) =>
    setExcluded((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const tab = (id: StudioView, text: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={view === id}
      onClick={() => setView(id)}
      className={`rounded-md px-3 py-1 text-[13px] font-medium ${view === id ? "bg-surface text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
    >
      {text}
    </button>
  );

  if (loadError) return <p role="alert" className="mx-auto mt-10 max-w-xl text-sm text-red-700">Couldn&apos;t load your resume: {(loadError as Error).message}</p>;

  const tailorable = data?.entries.filter(canExclude) ?? [];
  const noBullets = status ? status.bulletCount === 0 : false;
  const limitHit = Boolean(status?.enabled && status.allowed && tailorLeft === 0);

  return (
    <div className="mx-auto max-w-[1480px] space-y-4">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <Link href={`/discover/${job.id}`} className="inline-flex items-center gap-1 text-[13px] text-slate-600 hover:text-slate-900">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back to the posting
          </Link>
          <h1 className="mt-1 text-2xl font-medium text-slate-950">{job.role}</h1>
          <p className="text-sm text-slate-600">{job.company}</p>
        </div>
        <div role="tablist" aria-label="Resume version" className="inline-flex rounded-lg bg-slate-100 p-0.5">
          {tab("original", "Original")}
          {tab("tailored", "Tailored")}
        </div>
        <div className="flex flex-wrap gap-2">
          {appId ? (
            <span className={`${secondary} cursor-default text-slate-600 hover:bg-transparent`}>
              <Check className="h-4 w-4 text-accent" aria-hidden /> Tracked
            </span>
          ) : (
            <button type="button" onClick={track} disabled={busy} className={secondary}>
              <Plus className="h-4 w-4" aria-hidden /> Track this role
            </button>
          )}
          <button type="button" onClick={download} disabled={!data} className={primary}>
            <Download className="h-4 w-4" aria-hidden /> Download
          </button>
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label="Resume preview" className="min-w-0">
          <div ref={frame} className="overflow-hidden rounded-xl bg-slate-100 shadow-md" style={{ height }}>
            <div ref={sheet} style={{ width: SHEET_WIDTH, transform: `scale(${scale})`, transformOrigin: "top left" }}>
              {showEmpty ? (
                <div className="flex items-center justify-center bg-white text-center text-sm text-slate-600" style={{ width: SHEET_WIDTH, height: SHEET_HEIGHT, fontSize: 18 }}>
                  Nothing tailored for this role yet. Use Tailor in the side panel.
                </div>
              ) : (
                model && <ResumePreview model={model} changed={changed} />
              )}
            </div>
          </div>
        </section>

        <aside aria-label="Tailoring" className="min-w-0 space-y-5 lg:sticky lg:top-20">
          <section aria-labelledby="ts-tailor" className="space-y-2">
            <h2 id="ts-tailor" className={heading}>Tailor</h2>
            {status && !status.enabled ? (
              <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">AI tools are coming soon.</p>
            ) : (
              <>
                <p className="text-sm text-slate-600">
                  Picks and rewrites your most relevant bullets for this posting, using only what you wrote. {!appId && "Tailoring adds the role to your tracker."}
                </p>
                <button type="button" onClick={runTailor} disabled={busy || !status || limitHit || noBullets} className={primary}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
                  {tailor ? "Tailor again" : "Tailor my resume"}
                </button>
                {status?.enabled && <p className="text-xs text-slate-500">{tailorLeft} left this month</p>}
              </>
            )}
            {noBullets && (
              <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                Add your experience to your <Link href="/resume" className="underline">Resume</Link> first. The AI only works from what you&apos;ve written.
              </p>
            )}
            {limitHit && (
              <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">
                {status?.pro ? "You've used this month's tailoring." : "You've used this month's free tailoring."}{" "}
                {!status?.pro && <Link href="/pricing" className="font-medium underline">See Pro</Link>}
              </p>
            )}
            {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
          </section>

          {diff ? (
            <>
              <section aria-labelledby="ts-changed" className="space-y-2">
                <h2 id="ts-changed" className={heading}>What changed · {diff.changes.length} of {tailor!.bullets.length} reworded</h2>
                {diff.changes.length ? (
                  <ul className="space-y-2">
                    {diff.changes.map((b) => (
                      <li key={b.bullet_id} className="rounded-lg border border-slate-200 p-3 text-[13px]">
                        <p className="text-slate-500 line-through decoration-slate-300">{b.source.content}</p>
                        <p className="mt-1 font-medium text-slate-900">{b.text}</p>
                        <p className="mt-1 text-slate-600">{b.why}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-slate-600">Your wording already fits; only the choice and order of bullets changed.</p>
                )}
                {tailor!.bullets.some((b) => b.reverted) && (
                  <p className="text-xs text-amber-700">Some rewrites added a number you hadn&apos;t written, so those keep your wording.</p>
                )}
              </section>
              <KeywordList id="ts-added" title="Added keywords" tone="bg-emerald-50 text-emerald-800" items={diff.added} empty="No new keywords; your wording already named what this job asks for." />
              <KeywordList id="ts-missing" title="Still missing" tone="bg-amber-50 text-amber-800" items={diff.missing} empty="Your bullets cover every requirement we found." />
            </>
          ) : (
            job.skills.length > 0 && <KeywordList id="ts-asks" title="This role asks for" tone="bg-slate-100 text-slate-700" items={job.skills} empty="" />
          )}

          {tailorable.length > 0 && (
            <section aria-labelledby="ts-include" className="space-y-2">
              <h2 id="ts-include" className={heading}>Include in the resume</h2>
              <ul className="space-y-1">
                {tailorable.map((e) => (
                  <li key={e.id}>
                    <label className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm text-slate-800 hover:bg-slate-900/[0.04]">
                      <input type="checkbox" checked={!excluded.has(e.id)} onChange={() => toggle(e.id)} className="mt-1 h-4 w-4 accent-accent" />
                      <span>
                        {e.title}
                        {e.organization && <span className="text-slate-500">, {e.organization}</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-slate-500">Unchecked entries leave the preview and the download. Education always stays.</p>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function KeywordList({ id, title, tone, items, empty }: { id: string; title: string; tone: string; items: string[]; empty: string }) {
  return (
    <section aria-labelledby={id} className="space-y-1.5">
      <h2 id={id} className={heading}>{title}</h2>
      {items.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {items.map((k) => <li key={k} className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{k}</li>)}
        </ul>
      ) : (
        <p className="text-[13px] text-slate-600">{empty}</p>
      )}
    </section>
  );
}
