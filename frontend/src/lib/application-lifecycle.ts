// The one place that decides how an application moves between stages. Every caller (the
// tracker, CSV import, the apply kit's receipt, the extension, MCP) builds its write from here,
// so the rule can't drift. "today" is always the user's local date, passed in by the caller.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./supabase/database.types";
import type { DbStatus } from "./mappers";

export const DEFAULT_TIMEZONE = "America/Toronto";

/**
 * A moment formatted in a timezone (YYYY-MM-DD unless options say otherwise); unknown or missing
 * zones fall back to Toronto. Server code runs in UTC, so a date a user reads must go through here.
 */
export function formatDateIn(date: Date, timeZone?: string | null, options: Intl.DateTimeFormatOptions = {}): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { ...options, timeZone: timeZone || DEFAULT_TIMEZONE }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { ...options, timeZone: DEFAULT_TIMEZONE }).format(date);
  }
}

/** Today's date (YYYY-MM-DD) in a timezone; unknown or missing zones fall back to Toronto. */
export function todayIn(timeZone?: string | null, now = new Date()): string {
  return formatDateIn(now, timeZone);
}

/** A Date as YYYY-MM-DD in the runtime's own timezone (the browser's, in client code). */
export function localIsoDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * A date a client says is its local today. Clients are untrusted, so it must be a real
 * YYYY-MM-DD within a day of now (every timezone on Earth is); otherwise use the fallback zone.
 */
export function clientToday(sent: unknown, fallbackZone?: string | null, now = new Date()): string {
  if (typeof sent === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sent)) {
    const ms = Date.parse(`${sent}T12:00:00Z`);
    if (!Number.isNaN(ms) && Math.abs(ms - now.getTime()) <= 36 * 3600 * 1000) return sent;
  }
  return todayIn(fallbackZone, now);
}

/** applied_at for a new application: wishlist cards haven't been applied to yet. */
export function appliedAtOnCreate(status: DbStatus, today: string): string | null {
  return status === "wishlist" ? null : today;
}

/** The write for moving an application: the first move out of the wishlist records the applied date. */
export function moveTo(
  current: { applied_at: string | null },
  next: DbStatus,
  today: string
): { status: DbStatus; applied_at?: string } {
  return next !== "wishlist" && !current.applied_at ? { status: next, applied_at: today } : { status: next };
}

/** The user submitted it: wishlist cards become Applied, everything else keeps its stage. */
export function markSubmitted(current: { status: DbStatus; applied_at: string | null }, today: string) {
  return moveTo(current, current.status === "wishlist" ? "applied" : current.status, today);
}

/** The user's local today: the date their client sent if it's plausible, else their saved timezone's. */
export async function userToday(db: SupabaseClient<Database>, userId: string, sent?: unknown): Promise<string> {
  if (typeof sent === "string" && clientToday(sent, null) === sent) return sent;
  const { data } = await db.from("profiles").select("timezone").eq("id", userId).maybeSingle();
  return todayIn(data?.timezone);
}
