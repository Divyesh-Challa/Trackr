"use client";

import React, { useRef } from "react";
import { digitsOnly } from "@/lib/auth/password";

const LENGTH = 6;

/** Six single-digit boxes. A paste into any box fills all of them, and the last digit calls onComplete. */
export default function OtpBoxes({
  value, onChange, onComplete, disabled,
}: { value: string; onChange: (v: string) => void; onComplete: (v: string) => void; disabled?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const focus = (i: number) => refs.current[Math.max(0, Math.min(LENGTH - 1, i))]?.focus();

  const set = (next: string, focusAt: number) => {
    onChange(next);
    focus(focusAt);
    if (next.length === LENGTH) onComplete(next);
  };

  return (
    <div className="flex gap-2" role="group" aria-label="6-digit code">
      {Array.from({ length: LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={value[i] ?? ""}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1}`}
          maxLength={LENGTH}
          disabled={disabled}
          autoFocus={i === 0}
          onChange={(e) => {
            const typed = digitsOnly(e.target.value);
            if (!typed) return set(value.slice(0, i) + value.slice(i + 1), i);
            const next = digitsOnly(value.slice(0, i) + typed + value.slice(i + 1));
            set(next, Math.min(i + typed.length, LENGTH - 1));
          }}
          onPaste={(e) => {
            e.preventDefault();
            const pasted = digitsOnly(e.clipboardData.getData("text"));
            if (pasted) set(pasted, pasted.length);
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !value[i]) { e.preventDefault(); set(value.slice(0, Math.max(0, i - 1)), i - 1); }
            if (e.key === "ArrowLeft") focus(i - 1);
            if (e.key === "ArrowRight") focus(i + 1);
          }}
          className="h-14 w-full min-w-0 rounded-xl border border-slate-300 bg-transparent text-center text-title font-medium text-slate-950 focus:border-slate-950 focus:outline-none focus:ring-0 disabled:opacity-60"
        />
      ))}
    </div>
  );
}
