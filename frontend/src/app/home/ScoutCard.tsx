"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUp, Sparkles } from "lucide-react";
import { getAiStatus } from "@/app/actions/ai";

const PROMPTS = ["What should I follow up on this week?", "Which open roles fit my skills best?", "Any new grad roles posted recently?"];

const ask = (text: string) => window.dispatchEvent(new CustomEvent("scout:open", { detail: text }));

/** Home's way into Scout: type or pick a question and it opens in the Scout rail. */
export default function ScoutCard() {
  const { data: status } = useQuery({ queryKey: ["ai-status"], queryFn: () => getAiStatus() });
  const [text, setText] = useState("");
  if (!status?.enabled || !status.allowed) return null;

  return (
    <section aria-labelledby="scout-card" className="rounded-2xl bg-surface p-5 shadow-sm lg:flex-[2]">
      <h2 id="scout-card" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-accent-ink">
          <Sparkles className="h-4 w-4" aria-hidden />
        </span>
        Ask Scout
      </h2>
      <p className="mt-2 text-[13px] text-slate-600">Scout knows the live feed and your tracker. It drafts, you decide.</p>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          ask(text.trim());
          setText("");
        }}
      >
        <label htmlFor="scout-card-input" className="sr-only">Ask Scout</label>
        <input
          id="scout-card-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Which of my applications should I chase?"
          className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-surface px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
        />
        <button type="submit" aria-label="Open in Scout" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-ink transition hover:bg-accent-hover active:scale-[0.97]">
          <ArrowUp className="h-4 w-4" aria-hidden />
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {PROMPTS.map((p) => (
          <button key={p} type="button" onClick={() => ask(p)} className="rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700 transition hover:bg-slate-200">
            {p}
          </button>
        ))}
      </div>
    </section>
  );
}
