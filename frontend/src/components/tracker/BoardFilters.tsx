"use client";

import { Check, Search } from "lucide-react";
import { Menu } from "@/app/discover/FilterMenu";

const WORK_MODELS = [
  { id: "ALL", label: "Any work model" },
  { id: "REMOTE", label: "Remote" },
  { id: "HYBRID", label: "Hybrid" },
  { id: "ONSITE", label: "On-site" },
] as const;
export type WorkModel = (typeof WORK_MODELS)[number]["id"];

/** The tracker's search box and work-model menu (board and list views). */
export default function BoardFilters({
  search,
  onSearch,
  workModel,
  onWorkModel,
}: {
  search: string;
  onSearch: (q: string) => void;
  workModel: WorkModel;
  onWorkModel: (m: WorkModel) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-72">
        <label htmlFor="board-search" className="sr-only">
          Search applications
        </label>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          id="board-search"
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search company, role, city"
          className="w-full rounded-lg border border-slate-300 bg-surface py-2 pl-9 pr-3 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
        />
      </div>
      <Menu label={WORK_MODELS.find((m) => m.id === workModel)!.label} count={workModel === "ALL" ? 0 : 1}>
        {(close) => (
          <div className="flex flex-col gap-1">
            {WORK_MODELS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={workModel === m.id}
                onClick={() => {
                  onWorkModel(m.id);
                  close();
                }}
                className={`flex items-center justify-between gap-6 rounded-lg px-2.5 py-2 text-left text-sm font-medium ${
                  workModel === m.id ? "bg-slate-100 text-slate-950" : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                {m.label}
                {workModel === m.id && <Check className="h-4 w-4" aria-hidden />}
              </button>
            ))}
          </div>
        )}
      </Menu>
    </div>
  );
}
