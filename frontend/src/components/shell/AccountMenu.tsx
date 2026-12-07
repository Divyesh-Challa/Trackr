"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { User } from "@supabase/supabase-js";
import { LogOut, Sparkles } from "lucide-react";
import { springs } from "@/lib/motion-tokens";
import { AUTOFILL, EXTRAS, FEEDBACK, MCP, PROFILE } from "./nav";

/** Everything outside the loop: your account, setup for autofill and AI assistants, guides, plan, sign out. */
export default function AccountMenu({ user, pro }: { user: User; pro: boolean }) {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const groups = [[PROFILE, AUTOFILL, MCP], EXTRAS.filter((l) => l.href !== "/pricing"), [FEEDBACK]];
  const item = "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-slate-700 transition hover:bg-slate-100 hover:text-slate-950";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Account and more"
        className="grid h-8 w-8 place-items-center rounded-full bg-slate-200 text-xs font-semibold uppercase text-slate-700 transition hover:bg-slate-300"
      >
        {user.email?.[0] ?? "?"}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label="Account and more"
            initial={{ opacity: 0, y: reduce ? 0 : -6, scale: reduce ? 1 : 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: reduce ? 0 : -4 }}
            transition={springs.modal}
            className="absolute right-0 top-10 z-50 w-72 origin-top-right rounded-xl bg-surface p-1.5 shadow-xl"
          >
            <div className="px-2.5 py-2">
              <p className="truncate text-[13px] font-medium text-slate-900" title={user.email ?? undefined}>{user.email}</p>
              <p className="text-xs text-slate-500">{pro ? "Pro" : "Free plan"}</p>
            </div>
            {!pro && (
              <Link role="menuitem" href="/pricing" className="mb-1 flex items-center gap-2 rounded-lg bg-slate-950 px-2.5 py-2 text-[13px] font-medium text-slate-50 transition hover:bg-slate-800">
                <Sparkles className="h-4 w-4" aria-hidden /> Try Pro free for 7 days
              </Link>
            )}
            {groups.map((g, i) => (
              <div key={i} className="border-t border-slate-200 py-1 first-of-type:border-t-0">
                {g.map((l) => (
                  <Link key={l.href} role="menuitem" href={l.href} className={item}>
                    <l.icon className="h-4 w-4 text-slate-500" aria-hidden /> {l.label}
                  </Link>
                ))}
              </div>
            ))}
            <form action="/auth/signout" method="post" className="border-t border-slate-200 pt-1">
              <button type="submit" role="menuitem" className={`${item} w-full`}>
                <LogOut className="h-4 w-4 text-slate-500" aria-hidden /> Sign out
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
