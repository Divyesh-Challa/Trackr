"use client";

import React from "react";
import { Receipt } from "lucide-react";

/** Opens the drawer's Receipts tab. It stops the event so it neither drags nor opens the card's default tab. */
export function ReceiptBadge({ onOpen, label }: { onOpen: () => void; label: string }) {
  return (
    <button
      type="button"
      title="Submission receipt"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-1.5 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Receipt className="h-3 w-3" aria-hidden />
      Receipt<span className="sr-only"> for {label}</span>
    </button>
  );
}
