"use client";

import { useEffect, useState } from "react";
import { closestCorners, pointerWithin, type CollisionDetection, useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Plus } from "lucide-react";
import { COLUMNS, sortByPosition } from "@/lib/board";
import { SortableCard } from "./ApplicationCard";
import { type Tab } from "./ApplicationDrawer";
import type { Application, ApplicationStatus } from "@/types";

export type Columns = Record<ApplicationStatus, string[]>;

// Drop where the pointer is; closestCorners alone picked the neighbouring column on wide boards. Keyboard drags have
// no pointer, so use the card's top-left corner, which the arrow keys place just inside the target column.
export const pointerFirst: CollisionDetection = (args) => {
  const pointerCoordinates = args.pointerCoordinates ?? { x: args.collisionRect.left + 1, y: args.collisionRect.top + 1 };
  const hits = pointerWithin({ ...args, pointerCoordinates });
  return hits.length ? hits : closestCorners(args);
};

export function groupIds(apps: Application[]): Columns {
  const cols = Object.fromEntries(COLUMNS.map((c) => [c.id, [] as string[]])) as unknown as Columns;
  for (const a of sortByPosition(apps)) cols[a.status]?.push(a.id);
  return cols;
}

export function useIsDesktop() {
  const [desktop, setDesktop] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return desktop;
}

export function Column({
  id,
  title,
  accent,
  ids,
  byId,
  onOpen,
  onAdd,
  receiptIds,
}: {
  id: ApplicationStatus;
  title: string;
  accent: string;
  ids: string[];
  byId: Map<string, Application>;
  onOpen: (id: string, tab?: Tab) => void;
  onAdd: (status: ApplicationStatus) => void;
  receiptIds: Set<string>;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${id}`, data: { status: id } });
  return (
    <section
      aria-label={`${title} column, ${ids.length} applications`}
      className={`flex min-w-[180px] flex-1 basis-0 flex-col rounded-xl bg-slate-200/45 transition-shadow ${isOver ? "ring-2 ring-accent/40" : ""}`}
    >
      <header className="flex items-center justify-between gap-1 px-3 py-2.5">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-800" title={title}>
          <span className={`h-2 w-2 shrink-0 rounded-full ${accent}`} aria-hidden />
          <span className="truncate">{title}</span>
          <span className="font-normal text-slate-500">{ids.length}</span>
        </h2>
        <button
          type="button"
          onClick={() => onAdd(id)}
          aria-label={`Add to ${title}`}
          className="rounded-lg p-1 text-slate-500 hover:bg-surface hover:text-slate-900"
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      </header>
      <SortableContext id={id} items={ids} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-3">
          {ids.length === 0 && (
            <li className="rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-xs text-slate-500">
              Drop a card here
            </li>
          )}
          {ids.map((appId) => {
            const app = byId.get(appId);
            return app ? <SortableCard key={appId} app={app} onOpen={onOpen} hasReceipt={receiptIds.has(appId)} /> : null;
          })}
        </ul>
      </SortableContext>
    </section>
  );
}

export const containerOf = (id: string, cols: Columns): ApplicationStatus | undefined => {
  if (id.startsWith("col:")) return id.slice(4) as ApplicationStatus;
  return (Object.keys(cols) as ApplicationStatus[]).find((k) => cols[k].includes(id));
};
