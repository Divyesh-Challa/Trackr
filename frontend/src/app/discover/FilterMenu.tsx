"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";

export function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
 active
 ? "border-slate-950 bg-slate-950 text-slate-50"
 : "border-slate-200 bg-surface text-slate-700 hover:border-slate-300 hover:bg-slate-50"
 }`}
    >
      {children}
    </button>
  );
}

/** A toolbar button that opens a small panel; closes on outside click and Escape. */
export function Menu({
  label,
  count = 0,
  align = "left",
  icon,
  children,
}: {
  label: string;
  count?: number;
  align?: "left" | "right";
  icon?: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex min-h-10 md:min-h-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition ${
 count > 0
 ? "border-slate-950 bg-slate-950 text-slate-50"
 : open
 ? "border-slate-400 bg-slate-50 text-slate-950"
 : "border-slate-200 bg-surface text-slate-700 hover:border-slate-300 hover:bg-slate-50"
 }`}
      >
        {icon}
        {label}
        {count > 0 && (
          <span className="rounded-full bg-slate-50/20 px-1.5 text-xs font-semibold leading-4">{count}</span>
        )}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className={`absolute top-full z-30 mt-2 w-max min-w-52 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-surface p-3 shadow-lg ${
              align === "right" ? "right-0" : "left-0"
            }`}
          >
            {children(() => setOpen(false))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}


