"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Brain, Loader2, Send, Sparkles, X } from "lucide-react";
import { useUser } from "@/lib/use-user";
import { useAiStatus } from "@/lib/use-ai-status";
import { askAssistant, type ChatMessage } from "@/app/actions/assistant";
import { rememberFact } from "@/app/actions/memory";
import { CompanyLogo } from "@/components/CompanyLogo";
import { AiFreeTierNotice } from "@/components/AiFreeTierNotice";
import type { DiscoveredJob } from "@/types";

type Turn = ChatMessage & { jobs?: DiscoveredJob[]; error?: boolean; remember?: { fact: string; state: "ask" | "saved" | "dismissed" | "failed" } };

const STARTERS = ["Which open roles fit my skills best?", "What should I follow up on this week?", "Any new grad roles posted recently?", "How do I stand out for a summer co-op?"];

/**
 * Scout's side panel, a rail that slides in over the right edge of the app shell. It stays mounted while
 * closed (inert, off-screen) so the conversation survives closing it. The shell owns `open`.
 */
export function Assistant({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useUser();
  const signedIn = Boolean(user);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, start] = useTransition();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const { data: status, refetch } = useAiStatus(signedIn);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [open]);

  // The feed's Scout bar and the palette open the rail (the shell listens too) with their text as the draft;
  // the shell's composer passes { text, send: true } to ask straight away.
  const sendRef = useRef<(text: string) => void>(undefined);
  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<string | { text: string; send?: boolean }>).detail;
      const text = typeof d === "string" ? d : d?.text;
      if (!text) return;
      if (typeof d === "object" && d.send && sendRef.current) sendRef.current(text);
      else setDraft(text);
    };
    window.addEventListener("scout:open", onOpen);
    return () => window.removeEventListener("scout:open", onOpen);
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  // Hidden until AI is switched on for this deployment and the user may use it.
  if (!signedIn || !status?.enabled || !status.allowed) return null;

  const send = (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const history: Turn[] = [...turns.filter((t) => !t.error), { role: "user", text: q }];
    setTurns((t) => [...t, { role: "user", text: q }]);
    setDraft("");
    start(async () => {
      const r = await askAssistant(history.map(({ role, text }) => ({ role, text }))).catch(() => ({
        ok: false as const,
        error: "Couldn't reach Scout. Try again.",
      }));
      setTurns((t) => [...t, r.ok ? { role: "assistant", text: r.data.text, jobs: r.data.jobs, remember: r.data.remember ? { fact: r.data.remember, state: "ask" } : undefined } : { role: "assistant", text: r.error, error: true }]);
      refetch();
    });
  };
  sendRef.current = send;

  const left = status.remaining.assistant;

  const setRemember = (i: number, state: NonNullable<Turn["remember"]>["state"]) =>
    setTurns((ts) => ts.map((t, n) => (n === i && t.remember ? { ...t, remember: { ...t.remember, state } } : t)));
  const saveMemory = async (i: number, fact: string) => {
    setRemember(i, "saved");
    const r = await rememberFact(fact).catch(() => ({ ok: false as const }));
    if (!r.ok) setRemember(i, "failed");
  };

  return (
    <aside
      aria-label="Scout, the Trackr assistant"
      inert={!open}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className={`fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-surface shadow-2xl transition-[transform,visibility] duration-300 ease-[cubic-bezier(.23,1,.32,1)] motion-reduce:transition-none sm:w-[400px] sm:border-l sm:border-slate-200 ${
        open ? "visible translate-x-0" : "invisible translate-x-full"
      }`}
    >
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-100 px-4">
            <div className="flex items-center gap-2.5">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-accent-ink"><Sparkles className="h-3.5 w-3.5" aria-hidden /></span>
              <div>
                <h2 className="text-sm font-semibold leading-tight text-slate-900">Scout</h2>
                <p className="text-[11px] leading-tight text-slate-500">Finds roles and keeps your search on track</p>
              </div>
            </div>
            <button type="button" onClick={onClose} aria-label="Close Scout" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
              <X className="h-4 w-4" aria-hidden />
            </button>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
            {!turns.length && (
              <div className="space-y-2">
                <p className="text-sm text-slate-600">Ask about open roles, your applications or your next step. Try:</p>
                {STARTERS.map((s) => (
                  <button key={s} type="button" onClick={() => send(s)} className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100">
                    {s}
                  </button>
                ))}
                {status.freeTier && <AiFreeTierNotice />}
              </div>
            )}
            {turns.map((t, i) => (
              <div key={i} className={t.role === "user" ? "flex justify-end" : "space-y-2"}>
                <p
                  className={
                    t.role === "user"
                      ? "max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-md bg-accent px-3 py-2 text-sm text-accent-ink"
                      : `whitespace-pre-line text-sm ${t.error ? "text-red-700" : "text-slate-800"}`
                  }
                  role={t.error ? "alert" : undefined}
                >
                  {t.text}
                </p>
                {t.jobs?.map((job) => (
                  <Link key={job.id} href={`/discover/${job.id}`} onClick={onClose} className="flex items-center gap-2.5 rounded-xl border border-slate-200 p-2.5 transition hover:border-blue-300">
                    <CompanyLogo name={job.company_name} domain={job.company_domain} className="h-8 w-8" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{job.role_title}</p>
                      <p className="truncate text-xs text-slate-500">{job.company_name} · {job.locations[0] ?? "Canada"}</p>
                    </div>
                    {job.match_percent != null && <span className="text-xs font-semibold text-emerald-700">{job.match_percent}%</span>}
                  </Link>
                ))}
                {t.remember && t.remember.state !== "dismissed" && (
                  <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-sm text-slate-700">
                    <Brain className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p>Remember: {t.remember.fact}</p>
                      {t.remember.state === "ask" && (
                        <div className="mt-1.5 flex gap-2">
                          <button type="button" onClick={() => saveMemory(i, t.remember!.fact)} className="rounded-lg bg-accent px-2.5 py-1 text-xs font-medium text-accent-ink hover:bg-accent-hover">
                            Remember this
                          </button>
                          <button type="button" onClick={() => setRemember(i, "dismissed")} className="rounded-lg px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-200">
                            No thanks
                          </button>
                        </div>
                      )}
                      {t.remember.state === "saved" && (
                        <p className="mt-1 text-xs text-slate-500">
                          Saved. Edit it in <Link href="/settings/memory#memory-heading" onClick={onClose} className="underline">your settings</Link>.
                        </p>
                      )}
                      {t.remember.state === "failed" && <p className="mt-1 text-xs text-red-700" role="alert">Couldn&apos;t save that.</p>}
                    </div>
                  </div>
                )}
              </div>
            ))}
            {busy && (
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Scout is looking through the feed…
              </p>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(draft);
            }}
            className="border-t border-slate-100 p-3"
          >
            <div className="flex items-end gap-2">
              <label htmlFor="assistant-input" className="sr-only">Message</label>
              <textarea
                id="assistant-input"
                ref={inputRef}
                rows={1}
                value={draft}
                maxLength={1500}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send(draft);
                  }
                }}
                placeholder={left === 0 ? "You've used this month's messages" : "Ask anything about your search"}
                disabled={left === 0}
                className="max-h-32 min-h-[40px] flex-1 resize-none rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-slate-900 focus:border-accent focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
              <button type="submit" disabled={busy || !draft.trim() || left === 0} aria-label="Send" className="rounded-xl bg-accent p-2.5 text-accent-ink transition hover:bg-accent-hover disabled:opacity-50">
                <Send className="h-4 w-4" aria-hidden />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-600">{left} messages left this month · Answers can be wrong, so check the posting</p>
          </form>
    </aside>
  );
}
