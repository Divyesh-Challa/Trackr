"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Shuffle, Trash2 } from "lucide-react";
import { DISCIPLINES } from "@/lib/feed";
import { useAiStatus } from "@/lib/use-ai-status";
import { answerPractice, deletePracticeAnswer, type PracticeFeedback } from "@/app/actions/practice";

type Question = { id: number; category: string; discipline: string | null; prompt: string };
type Answer = { id: string; question_id: number; answer: string; feedback: unknown; created_at: string };

const CATEGORIES = [
  { id: "behavioural", label: "Behavioural" },
  { id: "fundamentals", label: "Fundamentals" },
  { id: "role", label: "Your field" },
] as const;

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

export default function PracticeView({ questions, answers, field }: { questions: Question[]; answers: Answer[]; field: string | null }) {
  const router = useRouter();
  const ai = useAiStatus();
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]["id"]>("behavioural");
  const [discipline, setDiscipline] = useState(field && DISCIPLINES.some((d) => d.code === field) ? field : "software");
  const pool = useMemo(
    () => questions.filter((q) => q.category === category && (category !== "role" || q.discipline === discipline)),
    [questions, category, discipline]
  );
  const answered = useMemo(() => new Set(answers.map((a) => a.question_id)), [answers]);
  // Start on the first question not answered yet; Shuffle picks another at random.
  const [picked, setPicked] = useState<number | null>(null);
  const current = pool.find((q) => q.id === picked) ?? pool.find((q) => !answered.has(q.id)) ?? pool[0];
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
    router.refresh();
  };

  return (
    <div className="mt-6 space-y-8">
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
              <button type="button" disabled={busy || text.trim().length < 20} onClick={() => submit(true)} className={`${btn} bg-slate-900 text-white hover:bg-slate-800`}>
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
  );
}
