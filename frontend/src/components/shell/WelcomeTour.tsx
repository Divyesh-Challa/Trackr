"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { updateProfile } from "@/lib/api";
import { useAiStatus } from "@/lib/use-ai-status";
import Dialog from "../ui/Dialog";

/** Each stop points at an element tagged data-tour in the shell; one that isn't on screen (phones) falls back to a centred card. */
const STOPS = [
  { id: "find", title: "Find", body: "A fresh feed of Canadian internships, co-ops and new-grad roles, refreshed all day. Filter it, then save what you like." },
  { id: "prep", title: "Prep", body: "Build your resume, tailor it to a posting and practise interview questions before you apply." },
  { id: "apply", title: "Apply", body: "Your wishlist, soonest deadline first. Open the apply kit, check the answers and press Submit yourself." },
  { id: "track", title: "Track", body: "Every application on one board, from wishlist to offer, with the follow-ups that need you." },
  { id: "search", title: "Search and jump", body: "Press ⌘K (Ctrl+K on Windows) to search roles or jump to any page." },
  { id: "scout", title: "Ask Scout", body: "Ask about your search in plain words. Scout answers from your own resume and tracker." },
];

function targetRect(id: string): DOMRect | null {
  const el = [...document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`)].find((e) => e.getClientRects().length > 0);
  if (!el) return null;
  el.scrollIntoView({ block: "nearest" });
  return el.getBoundingClientRect();
}

export default function WelcomeTour({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const { data: ai } = useAiStatus();
  // Shown once the setup wizard is finished (or skipped) and the tour hasn't been seen.
  const { data: due } = useQuery({
    queryKey: ["tour", userId],
    queryFn: async () => {
      const db = createClient();
      const [{ data: p }, { data: a }] = await Promise.all([
        db.from("profiles").select("toured_at").maybeSingle(),
        db.from("application_profiles").select("onboarded_at").maybeSingle(),
      ]);
      return Boolean(a?.onboarded_at) && p != null && p.toured_at == null;
    },
    staleTime: Infinity,
  });
  const [stop, setStop] = useState(-1); // -1 is the welcome modal
  const finished = useRef(false);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    queryClient.setQueryData(["tour", userId], false);
    void updateProfile({ toured_at: new Date().toISOString() }).catch(() => {});
  }, [queryClient, userId]);

  if (!due) return null;
  if (stop < 0) return <Welcome ai={ai} onStart={() => setStop(0)} onClose={finish} />;
  return <Spotlight index={stop} onIndex={setStop} onClose={finish} />;
}

function Welcome({ ai, onStart, onClose }: { ai: ReturnType<typeof useAiStatus>["data"]; onStart: () => void; onClose: () => void }) {
  const aiOn = ai?.enabled && ai.allowed;
  return (
    <Dialog open onClose={onClose} title="Welcome to Trackr" description={`You're on the ${ai?.pro ? "Pro" : "Free"} plan.`}>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
        <li>The full job feed, the tracker, the resume builder and the daily digest.</li>
        {aiOn && ai && <li>Scout: {ai.limits.assistant} messages a month.</li>}
        {aiOn && ai && <li>Apply kits (tailored resume and cover letter): {ai.limits.tailor} a month.</li>}
        <li>You always press Submit yourself.</li>
      </ul>
      <div className="mt-5 flex items-center justify-end gap-3">
        <button type="button" onClick={onClose} className="rounded-lg px-2 py-2 text-sm text-slate-600 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent">
          Skip the tour
        </button>
        <button type="button" autoFocus onClick={onStart} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          Show me around
        </button>
      </div>
    </Dialog>
  );
}

/** A native modal <dialog> gives the focus trap, Escape and inert page; the dimming is a huge shadow around the target. */
function Spotlight({ index, onIndex, onClose }: { index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [vh, setVh] = useState(0);
  const stop = STOPS[index];
  const last = index === STOPS.length - 1;

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);
  useLayoutEffect(() => {
    const measure = () => {
      setRect(targetRect(stop.id));
      setVh(window.innerHeight);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [stop.id]);

  const w = typeof window === "undefined" ? 320 : Math.min(320, window.innerWidth - 32);
  const below = rect ? rect.bottom + 12 + 190 < vh : true;
  const card: React.CSSProperties = rect
    ? {
        left: Math.max(16, Math.min(rect.left + rect.width / 2 - w / 2, window.innerWidth - w - 16)),
        width: w,
        ...(below ? { top: rect.bottom + 12 } : { bottom: vh - rect.top + 12 }),
      }
    : { left: "50%", top: "50%", width: w, transform: "translate(-50%, -50%)" };

  return (
    <dialog
      ref={ref}
      aria-labelledby="tour-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-dvw max-w-none overflow-hidden bg-transparent p-0 backdrop:bg-transparent"
    >
      {rect ? (
        <div
          aria-hidden
          className="pointer-events-none fixed rounded-xl outline-2 outline-white/80 motion-safe:transition-all motion-safe:duration-200"
          style={{ left: rect.left - 6, top: rect.top - 6, width: rect.width + 12, height: rect.height + 12, boxShadow: "0 0 0 100vmax rgb(0 0 0 / 0.55)" }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 bg-black/55" />
      )}
      <div className="fixed rounded-xl bg-surface p-4 text-slate-900 shadow-2xl ring-1 ring-slate-900/10" style={card}>
        <p className="font-mono text-[11px] uppercase tracking-wide text-slate-500">
          {index + 1} of {STOPS.length}
        </p>
        <h2 id="tour-title" className="mt-1 text-base font-semibold">{stop.title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-700">{stop.body}</p>
        <div className="mt-4 flex items-center gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-1.5 py-1.5 text-sm text-slate-600 hover:underline focus-visible:outline-2 focus-visible:outline-accent">
            Skip
          </button>
          <span className="flex-1" />
          {index > 0 && (
            <button type="button" onClick={() => onIndex(index - 1)} className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-accent">
              Back
            </button>
          )}
          <button
            key={index}
            type="button"
            autoFocus
            onClick={() => (last ? onClose() : onIndex(index + 1))}
            className="rounded-lg bg-accent px-3.5 py-1.5 text-sm font-semibold text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {last ? "Done" : "Next"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
