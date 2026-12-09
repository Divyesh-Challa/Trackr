"use client";

import { ChevronDown } from "lucide-react";
import Menu from "../ui/Menu";
import { COLUMNS } from "@/lib/board";
import type { ApplicationStatus } from "@/types";

export type WorkModel = "" | "ONSITE" | "HYBRID" | "REMOTE";

export const WORK_MODELS: { value: WorkModel; label: string }[] = [
  { value: "", label: "Not sure" },
  { value: "ONSITE", label: "On-site" },
  { value: "HYBRID", label: "Hybrid" },
  { value: "REMOTE", label: "Remote" },
];

const STATUSES = COLUMNS.map((c) => ({ value: c.id, label: c.title }));

/** Form-field menus (input look) for work model and status; `className` is the caller's input class. */
export function WorkModelField({ id, value, onChange, className }: { id: string; value: WorkModel; onChange: (v: WorkModel) => void; className: string }) {
  return (
    <Menu id={id} ariaLabel="Work model" value={value} options={WORK_MODELS} onChange={onChange} className={`${className} flex w-full items-center justify-between text-left`} block>
      {WORK_MODELS.find((m) => m.value === value)?.label}
      <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden />
    </Menu>
  );
}

export function StatusField({ id, value, onChange, className }: { id: string; value: ApplicationStatus; onChange: (v: ApplicationStatus) => void; className: string }) {
  return (
    <Menu id={id} ariaLabel="Status" value={value} options={STATUSES} onChange={onChange} className={`${className} flex w-full items-center justify-between text-left`} block>
      {STATUSES.find((s) => s.value === value)?.label}
      <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden />
    </Menu>
  );
}
