"use client";

import React, { useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowUp, Sparkles } from "lucide-react";
import { stageFor } from "./nav";

const SUGGEST: Record<string, string[]> = {
  home: ["What changed since yesterday?", "Plan my week"],
  find: ["Which of these fit me best?", "Only paid roles near me"],
  prep: ["Which bullet should I strengthen?"],
  apply: ["What should I apply to first?"],
  track: ["Who should I follow up with?"],
};

const ask = (text: string) => window.dispatchEvent(new CustomEvent("scout:open", { detail: { text, send: true } }));

/** Scout docked at the foot of the working panel: type or pick a suggestion and the rail opens with the answer. */
export default function ScoutComposer() {
  const pathname = usePathname();
  const [text, setText] = useState("");
  const stage = stageFor(pathname)?.id ?? "home";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        ask(text.trim());
        setText("");
      }}
      data-tour="scout"
      className="sticky bottom-4 z-30 mx-auto mb-4 hidden w-[min(640px,calc(100%-2rem))] items-center gap-2 rounded-xl bg-surface py-1.5 pl-3.5 pr-1.5 shadow-xl ring-1 ring-slate-300 md:flex"
    >
      <Sparkles className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
      <label htmlFor="scout-composer" className="sr-only">Ask Scout</label>
      <input
        id="scout-composer"
        value={text}
        maxLength={1000}
        onChange={(e) => setText(e.target.value)}
        placeholder="Ask Scout about your search"
        className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-slate-900 outline-none placeholder:text-slate-500 focus-visible:outline-none"
      />
      {!text &&
        SUGGEST[stage].map((s) => (
          <button key={s} type="button" onClick={() => ask(s)} className="hidden shrink-0 rounded-full px-2.5 py-1 text-xs text-slate-600 ring-1 ring-inset ring-slate-300 transition hover:bg-slate-100 hover:text-slate-900 lg:inline-flex">
            {s}
          </button>
        ))}
      <button type="submit" disabled={!text.trim()} aria-label="Send to Scout" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-950 text-slate-50 transition hover:bg-slate-800 disabled:opacity-30">
        <ArrowUp className="h-4 w-4" aria-hidden />
      </button>
    </form>
  );
}
