"use client";

import { ChevronDown } from "lucide-react";
import Menu from "../ui/Menu";
import { COLUMNS, STATUS_LABEL } from "@/lib/board";
import { STATUS_HUE } from "@/lib/status-hue";
import type { ApplicationStatus } from "@/types";

const dot = (s: ApplicationStatus) => <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_HUE[s].dot}`} />;
const options = COLUMNS.map((c) => ({ value: c.id, label: c.title, icon: dot(c.id) }));

/** The status pill as a menu. Moves go through the caller's `onChange`, the same path as a drag. */
export default function StatusMenu({
  status,
  onChange,
  ariaLabel,
  fixed,
  block,
}: {
  status: ApplicationStatus;
  onChange: (s: ApplicationStatus) => void;
  ariaLabel: string;
  fixed?: boolean;
  /** Full-width plain trigger for phone cards. */
  block?: boolean;
}) {
  return (
    <Menu
      value={status}
      options={options}
      onChange={onChange}
      ariaLabel={ariaLabel}
      fixed={fixed}
      className={
        block
          ? "press inline-flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-slate-800 shadow-sm hover:bg-slate-50"
          : `press inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-surface py-0.5 pl-2 pr-1.5 text-xs font-medium ${STATUS_HUE[status].pill}`
      }
    >
      {dot(status)}
      <span className={block ? "flex-1 text-left" : undefined}>{STATUS_LABEL[status]}</span>
      <ChevronDown className="h-3 w-3 opacity-60" aria-hidden />
    </Menu>
  );
}
