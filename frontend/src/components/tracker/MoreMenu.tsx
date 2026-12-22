"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Loader2, MoreHorizontal, Share2, Upload } from "lucide-react";

/** Rare tracker actions (CSV import and export) behind one button, so the header keeps a single primary action. */
export function MoreMenu({ onImport, onExport, onShareSeason, importing, canExport }: { onImport: () => void; onExport: () => void; onShareSeason: () => void; importing: boolean; canExport: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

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

  const item = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-100 hover:text-slate-950 disabled:opacity-60";
  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="More actions"
        className="press grid h-10 w-10 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-950"
      >
        {importing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MoreHorizontal className="h-5 w-5" aria-hidden />}
      </button>
      {open && (
        <div role="menu" aria-label="More actions" className="pop-in absolute right-0 top-11 z-50 w-48 origin-top-right rounded-xl bg-surface p-1.5 shadow-xl">
          <button type="button" role="menuitem" onClick={run(onImport)} disabled={importing} className={item}>
            <Upload className="h-4 w-4" aria-hidden /> Import CSV
          </button>
          <button type="button" role="menuitem" onClick={run(onExport)} disabled={!canExport} className={item}>
            <Download className="h-4 w-4" aria-hidden /> Export CSV
          </button>
          <button type="button" role="menuitem" onClick={run(onShareSeason)} disabled={!canExport} className={item}>
            <Share2 className="h-4 w-4" aria-hidden /> Share my season
          </button>
        </div>
      )}
    </div>
  );
}
