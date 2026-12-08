"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, ChevronRight, Shuffle, Trash2 } from "lucide-react";
import { GROUPS, groupProgress, nextQuestion, pickToday, poolFor, type GroupId } from "@/lib/practice-roadmap";
import { DISCIPLINES } from "@/lib/feed";
import { useAiStatus } from "@/lib/use-ai-status";
import { answerPractice, deletePracticeAnswer, type PracticeFeedback } from "@/app/actions/practice";

type Question = { id: number; category: string; discipline: string | null; prompt: string };
type Answer = { id: string; question_id: number; answer: string; feedback: unknown; created_at: string };

const CATEGORIES = GROUPS;
const TABS = [
  { id: "today", label: "Today" },
  { id: "prep", label: "Interview prep" },
  { id: "guides", label: "Guides" },
] as const;
type Tab = (typeof TABS)[number]["id"];
type GuideLink = { slug: string; title: string; description: string };

const btn = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50";

function Feedback({ f }: { f: PracticeFeedback }) {
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm text-slate-700">
      <p className="font-semibold text-slate-900">Overall {f.overall}/5</p>
      {f.strengths.length > 0 && (
        <>
          <p className="font-medium text-emerald-700">What worked</p>
          <ul className="list-disc pl-5">{f.strengths.map((s) => <li key={s}>{s}</li>)}</ul>
        </>
      )}
      {f.improvements.length > 0 && (
        <>
          <p className="font-medium text-amber-700">To improve</p>
          <ul className="list-disc pl-5">{f.improvements.map((s) => <li key={s}>{s}</li>)}</ul>
        </>
      )}
      <p className="text-slate-600"><span className="font-medium">Likely follow-up:</span> {f.follow_up}</p>
    </div>
  );
}

export default function PracticeView({ questions, answers, answeredIds, field, day, guides, initialTab }: { questions: Question[]; answers: Answer[]; answeredIds: number[]; field: string | null; day: number; guides: GuideLink[]; initialTab: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const showTab = (t: Tab) => {
    setTab(t);
    window.history.replaceState(null, "", t === "today" ? "/practice" : `/practice?tab=${t}`);
  };
  const onTabKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const t = TABS[(to + TABS.length) % TABS.length].id;
    showTab(t);
    document.getElementById(`practice-tab-${t}`)?.focus();
  };
  const router = useRouter();
  const ai = useAiStatus();
  const [category, setCategory] = useState<GroupId>("behavioural");
  const [discipline, setDiscipline] = useState(field && DISCIPLINES.some((d) => d.code === field) ? field : "software");
  const pool = useMemo(() => poolFor(questions, category, discipline), [questions, category, discipline]);
  // Saved this visit; counts at once instead of waiting for the refresh to bring new props.
  const [justSaved, setJustSaved] = useState<number[]>([]);
  const answered = useMemo(() => new Set([...answeredIds, ...justSaved]), [answeredIds, justSaved]);
  const progress = useMemo(() => groupProgress(questions, answered, discipline), [questions, answered, discipline]);
  const upNext = useMemo(() => nextQuestion(questions, answered, discipline), [questions, answered, discipline]);
  const [open, setOpen] = useState<GroupId | null>(null);
  // Start on an unanswered question that rotates by day of year; Another picks one at random.
  const [picked, setPicked] = useState<number | null>(null);
  const current = pool.find((q) => q.id === picked) ?? pickToday(pool, answered, day);
  const practise = (group: GroupId, q: Question) => {
    setCategory(group);
    if (group === "role" && q.discipline) setDiscipline(q.discipline);
    setPicked(q.id);
    setText("");
    setResult(null);
    showTab("today");
  };
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ feedback: PracticeFeedback | null; note?: string; error?: string } | null>(null);
  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q.prompt])), [questions]);
  const canGrade = Boolean(ai.data?.enabled && ai.data.allowed && (ai.data.remaining.practice_feedback ?? 0) > 0);

  const next = () => {
    const others = pool.filter((q) => q.id !== current?.id);
    if (others.length) setPicked(others[Math.floor(Math.random() * others.length)].id);
    setText("");
    setResult(null);
  };

  const submit = async (grade: boolean) => {
    if (!current) return;
    setBusy(true);
    setPicked(current.id); // keep it on screen once it counts as answered
    const r = await answerPractice(current.id, text, grade);
    setBusy(false);
    if (!r.ok) return setResult({ feedback: null, error: r.error });
    setResult({ feedback: r.feedback, note: r.note ?? (grade ? undefined : "Saved.") });
    setJustSaved((ids) => [...ids, current.id]);
    router.refresh();
  };

  return (
    <div className="mt-6">
      <div role="tablist" aria-label="Practice" onKeyDown={onTabKey} className="flex gap-6 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`practice-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`practice-panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => showTab(t.id)}
            className={`-mb-px border-b-2 pb-2 text-sm font-medium ${tab === t.id ? "border-slate-950 text-slate-950" : "border-transparent text-slate-600 hover:text-slate-900"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "prep" && (
        <div role="tabpanel" id="practice-panel-prep" aria-labelledby="practice-tab-prep" className="mt-6 space-y-6">
          {upNext && (
            <section aria-label="Next question" className="rounded-xl border border-slate-200 p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Next question</p>
              <p className="mt-1 text-base font-medium text-slate-950">{(upNext.question as Question).prompt}</p>
              <button type="button" onClick={() => practise(upNext.group, upNext.question as Question)} className={`${btn} mt-3 bg-slate-950 text-slate-50 hover:bg-slate-900`}>
                Answer it
              </button>
            </section>
          )}
          <ul aria-label="Topics" className="divide-y divide-slate-200 border-y border-slate-200">
            {progress.map((g) => {
              const qs = poolFor(questions, g.id, discipline);
              const expanded = open === g.id;
              return (
                <li key={g.id}>
                  <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : g.id)} className="flex w-full items-center gap-3 py-3 text-left">
                    <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${g.complete ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300"}`}>
                      {g.complete && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-950">{g.label}{g.id === "role" && <span className="font-normal text-slate-500"> · {DISCIPLINES.find((d) => d.code === discipline)?.label}</span>}</span>
                      <span role="progressbar" aria-label={`${g.label} progress`} aria-valuemin={0} aria-valuemax={g.total} aria-valuenow={g.answered} className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <span className="block h-full rounded-full bg-blue-600" style={{ width: `${g.total ? (g.answered / g.total) * 100 : 0}%` }} />
                      </span>
                    </span>
                    <span className="font-mono text-sm tabular-nums text-slate-700">{g.answered} / {g.total}</span>
                    <ChevronRight aria-hidden className={`h-4 w-4 text-slate-400 transition-transform ${expanded ? "rotate-90" : ""}`} />
                  </button>
                  {expanded && (
                    <ul className="mb-3 ml-8 divide-y divide-slate-100">
                      {qs.map((q) => (
                        <li key={q.id}>
                          <button type="button" onClick={() => practise(g.id, q)} className="flex w-full items-start gap-2 py-2 text-left text-sm text-slate-800 hover:text-slate-950">
                            <span className="mt-0.5 h-4 w-4 shrink-0">{answered.has(q.id) && <Check aria-label="Answered" className="h-4 w-4 text-blue-600" />}</span>
                            {q.prompt}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {tab === "guides" && (
        <div role="tabpanel" id="practice-panel-guides" aria-labelledby="practice-tab-guides" className="mt-6">
          <ul aria-label="Guides" className="divide-y divide-slate-200 border-y border-slate-200">
            {guides.map((g) => (
              <li key={g.slug}>
                <Link href={`/blog/${g.slug}`} className="block py-3 hover:bg-slate-50">
                  <span className="block text-sm font-medium text-slate-950">{g.title}</span>
                  <span className="block text-sm text-slate-600">{g.description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === "today" && (
    <div role="tabpanel" id="practice-panel-today" aria-labelledby="practice-tab-today" className="mt-6 space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Question type" className="inline-flex rounded-lg bg-slate-100 p-0.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={category === c.id}
              onClick={() => { setCategory(c.id); setPicked(null); setResult(null); }}
              className={`rounded-md px-3 py-1 text-[13px] font-medium ${category === c.id ? "bg-surface text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        {category === "role" && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <span className="sr-only">Field</span>
            <select value={discipline} onChange={(e) => { setDiscipline(e.target.value); setPicked(null); }} className="rounded-lg border border-slate-300 bg-surface px-2 py-1.5 text-sm">
              {DISCIPLINES.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}
            </select>
          </label>
        )}
      </div>

      {current && (
        <section aria-label="Question" className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-lg font-medium text-slate-950">{current.prompt}</h2>
            <button type="button" onClick={next} className={`${btn} shrink-0 text-slate-700 hover:bg-slate-100`}>
              <Shuffle className="h-4 w-4" aria-hidden /> Another
            </button>
          </div>
          {answered.has(current.id) && <p className="text-xs text-slate-500">You&apos;ve answered this before. Try it again and compare.</p>}
          <label htmlFor="practice-answer" className="sr-only">Your answer</label>
          <textarea
            id="practice-answer"
            rows={7}
            value={text}
            maxLength={5000}
            onChange={(e) => setText(e.target.value)}
            placeholder={current.category === "behavioural" ? "Situation, Task, what you did, and how it turned out." : "Explain it as you would to the interviewer."}
            className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm"
          />
          <div className="flex flex-wrap gap-2">
            {canGrade && (
              <button type="button" disabled={busy || text.trim().length < 20} onClick={() => submit(true)} className={`${btn} bg-slate-950 text-slate-50 hover:bg-slate-900`}>
                {busy ? "Grading…" : "Save and get feedback"}
              </button>
            )}
            <button type="button" disabled={busy || text.trim().length < 20} onClick={() => submit(false)} className={`${btn} border border-slate-300 text-slate-800 hover:bg-slate-50`}>
              Save answer
            </button>
          </div>
          {ai.data?.enabled && !canGrade && <p className="text-xs text-slate-500">You&apos;ve used this month&apos;s AI feedback. Answers still save.</p>}
          <div aria-live="polite" className="space-y-2">
            {result?.error && <p className="text-sm text-red-700">{result.error}</p>}
            {result?.note && <p className="text-sm text-slate-600">{result.note}</p>}
            {result?.feedback && <Feedback f={result.feedback} />}
          </div>
        </section>
      )}

      {answers.length > 0 && (
        <section aria-labelledby="past-answers" className="space-y-3 border-t border-slate-200 pt-6">
          <h2 id="past-answers" className="text-xs font-semibold uppercase tracking-wider text-slate-500">Your answers</h2>
          <ul className="space-y-3">
            {answers.map((a) => (
              <li key={a.id}>
                <details className="group rounded-lg border border-slate-200 p-3">
                  <summary className="flex cursor-pointer items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-slate-900">{byId.get(a.question_id)}</span>
                    <span className="shrink-0 text-xs text-slate-500">{new Date(a.created_at).toLocaleDateString("en-CA", { month: "short", day: "numeric" })}</span>
                  </summary>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{a.answer}</p>
                  {a.feedback ? <div className="mt-3"><Feedback f={a.feedback as PracticeFeedback} /></div> : null}
                  <button
                    type="button"
                    onClick={async () => { await deletePracticeAnswer(a.id); router.refresh(); }}
                    className="mt-2 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete
                  </button>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
      )}
    </div>
  );
}
