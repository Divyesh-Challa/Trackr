"use client";

import React from "react";
import { Check } from "lucide-react";
import {
  DISCIPLINES,
  JOB_TYPES,
  MIN_PAY,
  POSTED_WITHIN,
  PROVINCES,
  WORK_MODELS,
  termLabel,
  type FeedFilters,
} from "@/lib/feed";
import { Chip } from "./FilterMenu";

export type FilterToggle = (key: "provinces" | "terms" | "disciplines" | "workModels" | "jobTypes", value: string) => void;
export type FilterApply = (change: Partial<FeedFilters>) => void;

/** One definition for both the desktop menus and the phone sheet. */
export function buildFilterGroups(filters: FeedFilters, terms: string[], toggle: FilterToggle, apply: FilterApply) {
  const filterGroups: { label: string; count: number; body: (close: () => void) => React.ReactNode }[] = [
    {
      label: "Term",
      count: filters.terms.length,
      body: () => (
        <div className="flex flex-wrap gap-2">
          {terms.map((t) => (
            <Chip key={t} active={filters.terms.includes(t)} onClick={() => toggle("terms", t)}>
              {termLabel(t)}
            </Chip>
          ))}
        </div>
      ),
    },
    {
      label: "Location",
      count: filters.provinces.length,
      body: () => (
        <div className="grid grid-cols-2 gap-2">
          {PROVINCES.map((p) => (
            <Chip key={p.code} active={filters.provinces.includes(p.code)} onClick={() => toggle("provinces", p.code)}>
              {p.label}
            </Chip>
          ))}
        </div>
      ),
    },
    {
      label: "Work mode",
      count: filters.workModels.length,
      body: () => (
        <div className="flex flex-wrap gap-2">
          {WORK_MODELS.map((m) => (
            <Chip key={m.code} active={filters.workModels.includes(m.code)} onClick={() => toggle("workModels", m.code)}>
              {m.label}
            </Chip>
          ))}
        </div>
      ),
    },
    {
      label: "Program",
      count: filters.jobTypes.length,
      body: () => (
        <div className="flex flex-wrap gap-2">
          {JOB_TYPES.map((t) => (
            <Chip key={t.code} active={filters.jobTypes.includes(t.code)} onClick={() => toggle("jobTypes", t.code)}>
              {t.label}
            </Chip>
          ))}
        </div>
      ),
    },
    {
      label: "Field",
      count: filters.disciplines.length,
      body: () => (
        <div className="grid grid-cols-2 gap-2">
          {DISCIPLINES.map((d) => (
            <Chip key={d.code} active={filters.disciplines.includes(d.code)} onClick={() => toggle("disciplines", d.code)}>
              {d.label}
            </Chip>
          ))}
        </div>
      ),
    },
    {
      label: "Company",
      count: Number(filters.bigTech) + Number(filters.smallCompanies),
      body: () => (
        <div className="flex flex-wrap gap-2">
          <Chip active={filters.bigTech} onClick={() => apply({ bigTech: !filters.bigTech })}>
            Big tech
          </Chip>
          <Chip active={filters.smallCompanies} onClick={() => apply({ smallCompanies: !filters.smallCompanies })}>
            Startups &amp; mid-size
          </Chip>
        </div>
      ),
    },
    {
      label: "Pay & eligibility",
      count: Number(Boolean(filters.minPay)) + Number(filters.eligibleOnly),
      body: () => (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {MIN_PAY.map((p) => (
              <Chip key={p} active={filters.minPay === p} onClick={() => apply({ minPay: filters.minPay === p ? null : p })}>
                ${p}+/hr
              </Chip>
            ))}
          </div>
          <p className="text-xs text-slate-500">Only postings that state their pay. Yearly pay counts as 2,080 hours.</p>
          <Chip active={filters.eligibleOnly} onClick={() => apply({ eligibleOnly: !filters.eligibleOnly })}>
            Hide citizen/PR-only &amp; clearance roles
          </Chip>
        </div>
      ),
    },
    {
      label: "Posted",
      count: Number(Boolean(filters.postedWithin)),
      body: (close) => (
        <div className="flex flex-col gap-1">
          {[{ days: null, label: "Any time" }, ...POSTED_WITHIN].map((p) => (
            <button
              key={p.label}
              type="button"
              aria-pressed={filters.postedWithin === p.days}
              onClick={() => {
                apply({ postedWithin: p.days });
                close();
              }}
              className={`flex items-center justify-between gap-6 rounded-lg px-2.5 py-1.5 text-left text-sm ${
 filters.postedWithin === p.days ? "bg-slate-100 font-medium text-slate-950" : "text-slate-700 hover:bg-slate-50"
 }`}
            >
              {p.label}
              {filters.postedWithin === p.days && <Check className="h-4 w-4" aria-hidden />}
            </button>
          ))}
        </div>
      ),
    },
  ];
  return filterGroups;
}

export function buildActiveChips(filters: FeedFilters, toggle: FilterToggle, apply: FilterApply, setQuery: (q: string) => void) {
  const activeChips: { key: string; label: string; remove: () => void }[] = [
    ...filters.terms.map((t) => ({ key: `t-${t}`, label: termLabel(t), remove: () => toggle("terms", t) })),
    ...filters.provinces.map((p) => ({
      key: `p-${p}`,
      label: PROVINCES.find((x) => x.code === p)?.label ?? p,
      remove: () => toggle("provinces", p),
    })),
    // Browse pages link here with a metro's cities or a set of skills; one chip each keeps the bar short.
    ...(filters.cities.length
      ? [{ key: "city", label: filters.cities.length > 1 ? `${filters.cities[0]} area` : filters.cities[0], remove: () => apply({ cities: [] }) }]
      : []),
    ...(filters.skills.length
      ? [{ key: "skill", label: `Skills: ${filters.skills.slice(0, 2).join(", ")}${filters.skills.length > 2 ? ` +${filters.skills.length - 2}` : ""}`, remove: () => apply({ skills: [] }) }]
      : []),
    ...filters.workModels.map((m) => ({
      key: `m-${m}`,
      label: WORK_MODELS.find((x) => x.code === m)!.label,
      remove: () => toggle("workModels", m),
    })),
    ...filters.jobTypes.map((t) => ({
      key: `j-${t}`,
      label: JOB_TYPES.find((x) => x.code === t)!.label,
      remove: () => toggle("jobTypes", t),
    })),
    ...filters.disciplines.map((d) => ({
      key: `d-${d}`,
      label: DISCIPLINES.find((x) => x.code === d)?.label ?? d,
      remove: () => toggle("disciplines", d),
    })),
    ...(filters.bigTech ? [{ key: "big", label: "Big tech", remove: () => apply({ bigTech: false }) }] : []),
    ...(filters.smallCompanies ? [{ key: "small", label: "Startups & mid-size", remove: () => apply({ smallCompanies: false }) }] : []),
    ...(filters.postedWithin
      ? [{
          key: "posted",
          label: POSTED_WITHIN.find((p) => p.days === filters.postedWithin)!.label,
          remove: () => apply({ postedWithin: null }),
        }]
      : []),
    ...(filters.minPay ? [{ key: "pay", label: `$${filters.minPay}+/hr`, remove: () => apply({ minPay: null }) }] : []),
    ...(filters.eligibleOnly ? [{ key: "eligible", label: "No citizen/PR-only", remove: () => apply({ eligibleOnly: false }) }] : []),
    ...(filters.q ? [{ key: "q", label: `“${filters.q}”`, remove: () => { setQuery(""); apply({ q: "" }); } }] : []),
  ];
  return activeChips;
}
