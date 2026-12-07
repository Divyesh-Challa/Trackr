"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Sparkles, Wand2 } from "lucide-react";
import { CompanyLogo } from "@/components/CompanyLogo";
import { EASE, MatchRing, SAMPLE_ROLES, SAMPLE_SKILLS, ScoreBar, SkillChip, ago, skillMatch } from "./demo";

type Tailor = "idle" | "working" | "done";

/** The hero's workspace: pick a role and the detail pane, match breakdown and honest tailor preview follow. */
export function HeroDemo() {
  const [sel, setSel] = useState(SAMPLE_ROLES[0].id);
  const [tailor, setTailor] = useState<Tailor>("idle");
  // Posting ages tick with the visitor's clock; the first render matches the server's.
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 60_000)), 15_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (tailor !== "working") return;
    const id = setTimeout(() => setTailor("done"), 1500);
    return () => clearTimeout(id);
  }, [tailor]);

  const role = SAMPLE_ROLES.find((r) => r.id === sel)!;
  const m = skillMatch(role);

  return (
    <figure className="relative">
      <figcaption className="sr-only">
        A sample Trackr workspace. Choose a role to see its skill match, then preview an honest resume rewrite.
      </figcaption>
      <div className="overflow-hidden rounded-2xl bg-surface shadow-xl">
        {/* Window bar */}
        <div className="flex h-10 items-center gap-3 border-b border-white/[0.08] px-4">
          <span className="flex gap-1.5" aria-hidden>
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-2.5 w-2.5 rounded-full bg-white/[0.12]" />
            ))}
          </span>
          <span className="font-mono text-[11px] text-slate-500">trackr / feed</span>
          <span className="ml-auto rounded-full px-2 py-0.5 text-[11px] text-slate-500 ring-1 ring-inset ring-white/[0.08]">
            Sample résumé · illustrative
          </span>
        </div>

        <div className="grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {/* Role list */}
          <div className="flex flex-col border-b border-white/[0.08] p-2 md:border-b-0 md:border-r">
            <p className="flex items-center gap-2 px-3 pb-2 pt-2 text-[12px] text-slate-500">
              <span className="relative flex h-1.5 w-1.5" aria-hidden>
                <span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60 motion-reduce:animate-none" />
                <span className="relative h-1.5 w-1.5 rounded-full bg-accent" />
              </span>
              New for you
            </p>
            <ul className="space-y-0.5">
              {SAMPLE_ROLES.map((r) => {
                const active = r.id === sel;
                const p = skillMatch(r).percent;
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setSel(r.id);
                        setTailor("idle");
                      }}
                      className="relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left outline-none transition-colors hover:bg-white/[0.03] focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {active && (
                        <motion.span
                          layoutId="hero-sel"
                          transition={{ duration: 0.4, ease: EASE }}
                          className="absolute inset-0 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.08]"
                        />
                      )}
                      <CompanyLogo name={r.company} domain={r.domain} className="relative h-9 w-9" />
                      <span className="relative min-w-0 flex-1">
                        <span className={`block truncate text-[13.5px] font-medium ${active ? "text-slate-950" : "text-slate-700"}`}>{r.title}</span>
                        <span className="flex items-center gap-1.5 text-[12px] text-slate-500">
                          <span className="truncate">{r.company}</span>
                          <span aria-hidden>·</span>
                          <span className="shrink-0 font-mono tabular-nums">{ago(r.mins + elapsed)}</span>
                        </span>
                      </span>
                      <span className="relative">
                        <MatchRing percent={p} size={36} stroke={3} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-auto hidden border-t border-white/[0.06] px-3 pb-2 pt-4 text-[12px] leading-relaxed text-slate-500 md:block">
              Scores here use a sample resume. Sign in and they use yours: required skills count double, and the AI fit review is labelled as an estimate.
            </p>
          </div>

          {/* Detail pane */}
          <div className="relative min-h-[460px] p-5 sm:p-6">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={role.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.28, ease: EASE }}
              >
                <div className="flex items-start gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] text-slate-600">{role.company}</p>
                    <h3 className="mt-0.5 text-[19px] font-medium leading-snug tracking-[-0.01em] text-slate-950">{role.title}</h3>
                    <p className="mt-1.5 flex flex-wrap gap-x-2 text-[12.5px] text-slate-600">
                      <span>{role.where}</span>
                      <span aria-hidden>·</span>
                      <span>{role.term}</span>
                      <span aria-hidden>·</span>
                      <span className={role.pay ? "font-mono tabular-nums text-slate-950" : ""}>{role.pay ?? "Pay not stated"}</span>
                    </p>
                  </div>
                  <MatchRing percent={m.percent} size={64} stroke={5} />
                </div>

                <div className="mt-5 grid gap-3.5 sm:grid-cols-3">
                  <ScoreBar label="Required" value={m.req} max={role.required.length} text={`${m.req}/${role.required.length}`} />
                  <ScoreBar label="Nice to have" value={m.nice} max={role.nice.length} text={`${m.nice}/${role.nice.length}`} delay={0.08} />
                  <ScoreBar label="AI fit review" value={role.fit} max={100} text={`${role.fit}`} delay={0.16} />
                </div>

                <ul className="mt-5 flex flex-wrap gap-1.5" aria-label="Skills this role asks for">
                  {[...role.required, ...role.nice].map((s, i) => (
                    <SkillChip key={s} name={s} have={SAMPLE_SKILLS.has(s)} delay={0.1 + i * 0.04} />
                  ))}
                </ul>

                {/* Honest tailor preview */}
                <div className="mt-6 rounded-xl bg-background/60 p-4 ring-1 ring-inset ring-white/[0.08]">
                  <div className="flex items-center justify-between gap-3">
                    <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-slate-950">
                      <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden /> Tailor for this role
                    </p>
                    <button
                      type="button"
                      onClick={() => setTailor(tailor === "done" ? "idle" : "working")}
                      disabled={tailor === "working"}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-950 px-3 text-[12.5px] font-medium text-background transition hover:bg-white active:scale-[0.97] disabled:opacity-70"
                    >
                      <Wand2 className="h-3.5 w-3.5" aria-hidden />
                      {tailor === "working" ? "Tailoring…" : tailor === "done" ? "Show original" : "Preview tailor"}
                    </button>
                  </div>
                  <div className="relative mt-3 min-h-[92px] text-[13px] leading-relaxed" aria-live="polite">
                    {tailor === "working" && (
                      <motion.span
                        aria-hidden
                        className="absolute inset-x-0 -top-1 h-px origin-left bg-accent"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 1.5, ease: "linear" }}
                      />
                    )}
                    <motion.p
                      animate={{ opacity: tailor === "done" ? 0.75 : 1 }}
                      className={`transition-colors duration-300 ${
                        tailor === "done" ? "text-slate-500 line-through decoration-rose-600/70" : "text-slate-700"
                      }`}
                    >
                      {role.before}
                    </motion.p>
                    <AnimatePresence>
                      {tailor === "done" && (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.4, ease: EASE }}
                        >
                          <p className="mt-2 rounded-md bg-emerald-500/10 px-2 py-1 text-emerald-700">{role.after}</p>
                          <p className="mt-2 text-[11.5px] text-slate-500">Same facts, the job&apos;s words. Nothing added you haven&apos;t done.</p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </figure>
  );
}
