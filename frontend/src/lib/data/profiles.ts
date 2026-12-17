import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

type Db = SupabaseClient<Database>;

export const profileFullName = (db: Db) => db.from("profiles").select("full_name").maybeSingle();
export const profileTimezone = (db: Db) => db.from("profiles").select("timezone").maybeSingle();
/** Pass the user id to filter by it; the practice page relies on RLS alone. */
export function profileFeedDefaults(db: Db, userId?: string) {
  const q = db.from("profiles").select("feed_defaults");
  return (userId ? q.eq("id", userId) : q).maybeSingle();
}
export const previousActiveDay = (db: Db, today: string) =>
  db.from("user_activity").select("day").lt("day", today).order("day", { ascending: false }).limit(1);
