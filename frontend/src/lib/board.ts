import type { Application, ApplicationStatus } from "../types";
import { STATUS_HUE } from "./status-hue";

export const COLUMNS: { id: ApplicationStatus; title: string; accent: string }[] = [
  { id: "WISHLIST", title: "Wishlist", accent: STATUS_HUE.WISHLIST.dot },
  { id: "APPLIED", title: "Applied", accent: STATUS_HUE.APPLIED.dot },
  { id: "OA_SCHEDULED", title: "Online assessment", accent: STATUS_HUE.OA_SCHEDULED.dot },
  { id: "INTERVIEWING", title: "Interviewing", accent: STATUS_HUE.INTERVIEWING.dot },
  { id: "OFFER", title: "Offer", accent: STATUS_HUE.OFFER.dot },
  { id: "REJECTED", title: "Rejected", accent: STATUS_HUE.REJECTED.dot },
  { id: "WITHDRAWN", title: "Withdrawn", accent: STATUS_HUE.WITHDRAWN.dot },
];

export const STATUS_LABEL = Object.fromEntries(COLUMNS.map((c) => [c.id, c.title])) as Record<
  ApplicationStatus,
  string
>;

/** How many applications sit in each stage. */
export function stageCounts(apps: { status: ApplicationStatus }[]): Record<ApplicationStatus, number> {
  const counts = Object.fromEntries(COLUMNS.map((c) => [c.id, 0])) as Record<ApplicationStatus, number>;
  for (const a of apps) counts[a.status]++;
  return counts;
}

const GAP = 1024;

/**
 * Position for an item dropped between `before` and `after` (either may be missing).
 * Positions are sparse floats, so a move only ever rewrites the moved row.
 */
export function positionBetween(before: number | undefined, after: number | undefined): number {
  if (before === undefined && after === undefined) return GAP;
  if (before === undefined) return after! - GAP;
  if (after === undefined) return before + GAP;
  return (before + after) / 2;
}

export function sortByPosition(apps: Application[]): Application[] {
  return [...apps].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0) || b.updated_at.localeCompare(a.updated_at)
  );
}

export type DueInfo = { date: string; label: string; kind: "deadline" | "follow-up" | "task"; days: number };

function daysUntil(isoDate: string, today: Date): number {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const due = Date.UTC(y, m - 1, d);
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((due - now) / 86_400_000);
}

/** "today", "tomorrow", "in 5 days", "yesterday", "3 days ago", "3 weeks ago". */
export function relativeDay(isoDate: string, today = new Date()): string {
  const days = daysUntil(isoDate, today);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  const n = Math.abs(days);
  const span = n >= 14 ? `${Math.floor(n / 7)} weeks` : `${n} days`;
  return days > 0 ? `in ${span}` : `${span} ago`;
}

/** "Applied 6d ago" for cards still waiting on the company; null once there's a reply. */
export function appliedAgo(app: Application, today = new Date()): string | null {
  if (app.status !== "APPLIED" || !app.applied_date) return null;
  const days = -daysUntil(app.applied_date, today);
  if (days < 0) return null;
  return days === 0 ? "Applied today" : `Applied ${days}d ago`;
}

/** The most urgent upcoming date on an application, if any is within `withinDays` (or overdue). */
export function nextDue(app: Application, today = new Date(), withinDays = 7): DueInfo | null {
  const candidates: { date: string; kind: DueInfo["kind"] }[] = [];
  const closed = app.status === "REJECTED" || app.status === "WITHDRAWN" || app.status === "OFFER";
  if (app.deadline_at && app.status === "WISHLIST") candidates.push({ date: app.deadline_at, kind: "deadline" });
  if (app.follow_up_at && !closed) candidates.push({ date: app.follow_up_at, kind: "follow-up" });
  if (app.next_task_due && !closed) candidates.push({ date: app.next_task_due, kind: "task" });
  if (!candidates.length) return null;

  const soonest = candidates
    .map((c) => ({ ...c, days: daysUntil(c.date, today) }))
    .sort((a, b) => a.days - b.days)[0];
  if (soonest.days > withinDays) return null;

  const what = { deadline: "Deadline", "follow-up": "Follow up", task: "Task due" }[soonest.kind];
  const when =
    soonest.days < 0
      ? `${-soonest.days}d overdue`
      : soonest.days === 0
        ? "today"
        : soonest.days === 1
          ? "tomorrow"
          : `in ${soonest.days}d`;
  return { date: soonest.date, kind: soonest.kind, days: soonest.days, label: `${what} ${when}` };
}

export function matchesSearch(app: Application, q: string): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  return [app.company_name, app.role_title, app.job_location ?? ""].some((s) =>
    s.toLowerCase().includes(needle)
  );
}

/** "2026-11-28" → "Nov 28" (adds the year when it isn't this year). Read at local noon so no timezone shifts the day. */
export function shortDate(iso: string, today = new Date()): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }) });
}
