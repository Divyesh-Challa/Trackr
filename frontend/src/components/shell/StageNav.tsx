"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { springs } from "@/lib/motion-tokens";
import type { LoopCounts } from "@/app/actions/loop";
import { EXTRAS, HOME, STAGES, activeTool, isActive, stageFor, type Badge } from "./nav";

const tab = "relative flex h-full items-center gap-1.5 whitespace-nowrap px-2 text-[13px] transition-colors";

export function BadgeTag({ badge }: { badge: Badge }) {
  const tone = badge === "AI" ? "bg-blue-50 text-accent" : badge === "Pro" ? "text-amber-700 ring-1 ring-inset ring-amber-600/40" : "text-slate-600 ring-1 ring-inset ring-slate-300";
  return <span className={`rounded px-1 py-px font-mono text-[9.5px] font-medium uppercase tracking-wide ${tone}`}>{badge}</span>;
}

function Underline() {
  return <motion.span layoutId="stage-underline" transition={springs.glide} className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />;
}

/** The loop as navigation: Home · Find → Prep → Apply → Track, each with the user's own count. */
export function StageTabs({ signedIn, counts }: { signedIn: boolean; counts: LoopCounts | null | undefined }) {
  const pathname = usePathname();
  const current = stageFor(pathname);

  if (!signedIn) {
    const links = [...STAGES[0].tools, ...EXTRAS.filter((l) => l.href === "/pricing")];
    return (
      <nav aria-label="Main" className="hidden h-full items-stretch gap-1 md:flex">
        {links.map((l) => {
          const on = isActive(pathname, l.href);
          return (
            <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined} className={`${tab} ${on ? "font-medium text-slate-950" : "text-slate-600 hover:text-slate-950"}`}>
              {l.label}
              {on && <Underline />}
            </Link>
          );
        })}
      </nav>
    );
  }

  const count: Record<string, number | undefined> = { find: counts?.find, apply: counts?.apply, track: counts?.track };
  const homeOn = isActive(pathname, HOME.href);
  return (
    <nav aria-label="Main" className="hidden h-full items-stretch gap-1 md:flex">
      <Link href={HOME.href} aria-current={homeOn ? "page" : undefined} className={`${tab} ${homeOn ? "font-medium text-slate-950" : "text-slate-600 hover:text-slate-950"}`}>
        Home
        {homeOn && <Underline />}
      </Link>
      {STAGES.map((s, i) => {
        const on = current?.id === s.id;
        const n = count[s.id];
        return (
          <React.Fragment key={s.id}>
            <span aria-hidden className="self-center px-0.5 text-xs text-slate-300">{i ? "→" : "·"}</span>
            <Link href={s.tools[0].href} data-tour={s.id} aria-current={on ? "page" : undefined} className={`${tab} ${on ? "font-medium text-slate-950" : "text-slate-600 hover:text-slate-950"}`}>
              {s.label}
              {n ? <span className="font-mono text-[10.5px] font-medium tabular-nums text-slate-500">{n}</span> : null}
              {on && <Underline />}
            </Link>
          </React.Fragment>
        );
      })}
    </nav>
  );
}

/** The current stage's tools, in a thin row under the tabs. Stages with one tool don't need the row. */
export function ToolRow() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const stage = stageFor(pathname);
  if (!stage || stage.tools.length < 2) return null;
  const on = activeTool(stage, pathname, search);
  return (
    <nav aria-label={`${stage.label} tools`} className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/60 px-4 py-1.5 sm:px-6">
      {stage.tools.map((t) => {
        const active = t === on;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-[13px] transition ${active ? "bg-surface font-medium text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-950"}`}
          >
            <t.icon className="h-3.5 w-3.5" aria-hidden />
            {t.label}
            {t.badge && <BadgeTag badge={t.badge} />}
          </Link>
        );
      })}
    </nav>
  );
}
