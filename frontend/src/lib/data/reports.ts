import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

type Db = SupabaseClient<Database>;

export const latestReport = (db: Db) =>
  db.from("monthly_reports").select("month, figures").order("month", { ascending: false }).limit(1).maybeSingle();
export const latestReportMonth = (db: Db) =>
  db.from("monthly_reports").select("month").order("month", { ascending: false }).limit(1).maybeSingle();
export const listReports = (db: Db, limit: number) =>
  db.from("monthly_reports").select("month, figures").order("month", { ascending: false }).limit(limit);
export const reportForMonth = (db: Db, month: string) =>
  db.from("monthly_reports").select("month, figures, built_at").eq("month", month).maybeSingle();
