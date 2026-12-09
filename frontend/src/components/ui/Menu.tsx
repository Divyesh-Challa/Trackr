"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Check } from "lucide-react";

export type MenuOption<T extends string> = { value: T; label: string; icon?: React.ReactNode };

/**
 * A button that opens a list of choices (a styled replacement for a native select).
 * Arrow keys move, Enter/Space pick, Escape closes and returns focus, an outside click closes.
 * `fixed` positions the list against the viewport, for use inside a scrolling table (not inside the dialog).
 */
export default function Menu<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  id: triggerId,
  className,
  children,
  align = "left",
  fixed = false,
  block = false,
}: {
  value: T;
  options: MenuOption<T>[];
  onChange: (v: T) => void;
  ariaLabel: string;
  /** Lets a <label htmlFor> point at the trigger. */
  id?: string;
  className?: string;
  /** The trigger's content; defaults to the selected label. */
  children?: React.ReactNode;
  align?: "left" | "right";
  fixed?: boolean;
  /** Fill the parent's width (form fields). */
  block?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [up, setUp] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  const show = () => {
    if (trigger.current) {
      const r = trigger.current.getBoundingClientRect();
      const h = options.length * 36 + 12;
      // 80px keeps the list clear of the phone tab bar; flip up only when there is room above.
      setUp(r.bottom + h > window.innerHeight - 80 && r.top > h + 8);
      if (fixed) setPos({ top: r.bottom + h > window.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4, left: r.left });
    }
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    const onDown = (e: MouseEvent) => root.current && !root.current.contains(e.target as Node) && setOpen(false);
    // A viewport-fixed list can't follow its trigger, so it closes when anything scrolls or resizes.
    const onMove = (e: Event) => !(e.target instanceof Node && list.current?.contains(e.target)) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    if (fixed) {
      window.addEventListener("scroll", onMove, true);
      window.addEventListener("resize", onMove);
    }
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open, fixed]);

  const onKey = (e: React.KeyboardEvent) => {
    const items = Array.from(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => {
      e.preventDefault();
      items[(n + items.length) % items.length]?.focus();
    };
    if (e.key === "Escape") {
      // Without this the native dialog would also close.
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(items.length - 1);
    else if (e.key === "Tab") close(false);
  };

  const pick = (v: T) => {
    close(true);
    if (v !== value) onChange(v);
  };

  return (
    <div ref={root} className={`relative ${block ? "block" : "inline-block"}`} onKeyDown={open ? onKey : undefined}>
      <button
        ref={trigger}
        id={triggerId}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            show();
          }
        }}
        className={className}
      >
        {children ?? options.find((o) => o.value === value)?.label}
      </button>
      {open && (
        <div
          ref={list}
          id={id}
          role="listbox"
          aria-label={ariaLabel}
          style={fixed && pos ? { position: "fixed", top: pos.top, left: pos.left } : undefined}
          className={`pop-in z-50 min-w-44 rounded-xl bg-surface p-1.5 shadow-xl ${fixed ? "" : `absolute ${up ? "bottom-full mb-1" : "top-full mt-1"} ${align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left"}`}`}
        >
          {options.map((o) => (
            <div
              key={o.value}
              role="option"
              tabIndex={-1}
              aria-selected={o.value === value}
              onClick={() => pick(o.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  pick(o.value);
                }
              }}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-700 outline-none hover:bg-slate-100 hover:text-slate-950 focus-visible:bg-slate-100 focus-visible:text-slate-950"
            >
              {o.icon}
              <span className="flex-1 whitespace-nowrap">{o.label}</span>
              {o.value === value && <Check className="h-4 w-4 text-slate-500" aria-hidden />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
