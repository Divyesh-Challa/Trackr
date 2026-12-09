"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpDown } from "lucide-react";
import { ReceiptBadge } from "./ReceiptBadge";
import { STATUS_HUE } from "@/lib/status-hue";
import { COLUMNS, STATUS_LABEL, nextDue, shortDate, stageCounts } from "@/lib/board";
import type { Application, ApplicationStatus } from "@/types";

type SortKey = "company" | "status" | "applied" | "due" | "updated";

const daysAgo = (iso: string) => {
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return d <= 0 ? "Today" : d === 1 ? "Yesterday" : `${d}d ago`;
};

export default function ListView({
  apps,
  onOpen,
  onMove,
  receiptIds,
}: {
  apps: Application[];
  receiptIds: Set<string>;
  onOpen: (id: string, tab?: "receipts") => void;
  onMove: (id: string, status: ApplicationStatus) => void;
}) {
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "applied", asc: false });
  const [stage, setStage] = useState<ApplicationStatus | "ALL">("ALL");
  const counts = useMemo(() => stageCounts(apps), [apps]);
  const rows = useMemo(() => {
    const value = (a: Application): string | number => {
      switch (sort.key) {
        case "company": return a.company_name.toLowerCase();
        case "status": return Object.keys(STATUS_LABEL).indexOf(a.status);
        case "applied": return a.status === "WISHLIST" ? "" : a.applied_date;
        case "due": return nextDue(a, new Date(), 3650)?.days ?? Number.MAX_SAFE_INTEGER;
        case "updated": return a.updated_at;
      }
    };
    return apps.filter((a) => stage === "ALL" || a.status === stage).sort((a, b) => {
      const x = value(a), y = value(b);
      return (x < y ? -1 : x > y ? 1 : 0) * (sort.asc ? 1 : -1);
    });
  }, [apps, sort, stage]);

  const header = (key: SortKey, label: string) => (
    <th scope="col" aria-sort={sort.key === key ? (sort.asc ? "ascending" : "descending") : "none"} className="px-3 py-2 text-left font-medium">
      <button type="button" onClick={() => setSort((s) => ({ key, asc: s.key === key ? !s.asc : true }))} className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-slate-900">
        {label} <ArrowUpDown className="h-3.5 w-3.5" aria-hidden />
      </button>
    </th>
  );

  const tabs: { id: ApplicationStatus | "ALL"; title: string; count: number }[] = [
    { id: "ALL", title: "All", count: apps.length },
    ...COLUMNS.map((c) => ({ id: c.id, title: c.title, count: counts[c.id] })).filter((t) => t.count > 0),
  ];

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Stages" className="flex gap-1 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={stage === t.id}
            onClick={() => setStage(t.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${stage === t.id ? "bg-slate-950 text-slate-50" : "text-slate-600 hover:bg-slate-100"}`}
          >
            {t.title} <span className={`font-mono text-xs ${stage === t.id ? "text-slate-300" : "text-slate-500"}`}>{t.count}</span>
          </button>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl bg-surface shadow-sm">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
            <tr>
              {header("company", "Company & role")}
              {header("status", "Status")}
              <th scope="col" className="px-3 py-2 text-left font-medium">Location</th>
              {header("applied", "Applied")}
              {header("due", "Next date")}
              <th scope="col" className="px-3 py-2 text-left font-medium">Notes</th>
              {header("updated", "Updated")}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((a) => {
              const due = nextDue(a, new Date(), 3650);
              return (
                <tr key={a.id} data-glide data-app-id={a.id} data-status={a.status} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5">
                    <button type="button" onClick={() => onOpen(a.id)} className="text-left">
                      <span className="block font-medium text-slate-950 hover:text-slate-600">{a.role_title}</span>
                      <span className="text-sm text-slate-600">{a.company_name}</span>
                    </button>
                    {receiptIds.has(a.id) && (
                      <span className="mt-1 block">
                        <ReceiptBadge label={`${a.role_title} at ${a.company_name}`} onOpen={() => onOpen(a.id, "receipts")} />
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className={`relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border py-0.5 pl-2 text-xs font-medium ${STATUS_HUE[a.status].pill} focus-within:ring-2 focus-within:ring-accent/40`}>
                      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${STATUS_HUE[a.status].dot}`} />
                      <select
                        aria-label={`Status of ${a.role_title} at ${a.company_name}`}
                        value={a.status}
                        onChange={(e) => onMove(a.id, e.target.value as ApplicationStatus)}
                        className="cursor-pointer appearance-none bg-transparent pr-2 outline-none [field-sizing:content]"
                      >
                        {COLUMNS.map((c) => (
                          <option key={c.id} value={c.id}>{c.title}</option>
                        ))}
                      </select>
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">{a.job_location ?? "—"}</td>
                  <td className="px-3 py-2.5 text-slate-600">{a.status !== "WISHLIST" && a.applied_date ? shortDate(a.applied_date) : "—"}</td>
                  <td className={`px-3 py-2.5 ${due && due.days < 0 ? "text-rose-700" : "text-slate-600"}`}>{due ? due.label : "—"}</td>
                  <td className="px-3 py-2.5 tabular-nums text-slate-600">{a.note_count || "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{daysAgo(a.updated_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
