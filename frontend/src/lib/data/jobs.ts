import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

type Db = SupabaseClient<Database>;

export const countActiveJobs = (db: Db) => db.from("jobs").select("id", { count: "exact", head: true }).eq("is_active", true);
export const activeJobCompanies = (db: Db) => db.from("jobs").select("company_name, company_domain").eq("is_active", true).limit(5000);
export const countJobsSince = (db: Db, since: string) =>
  db.from("jobs").select("id", { count: "exact", head: true }).eq("is_active", true).gt("first_seen_at", since);
export const latestArrivals = (db: Db, since: string, limit = 5) =>
  db.from("job_feed")
    .select("id, title, company_name, company_domain, first_seen_at, match_percent")
    .eq("is_active", true)
    .gt("first_seen_at", since)
    .order("first_seen_at", { ascending: false })
    .limit(limit);
/** Every open role with the columns the landing page's counts, live panel and weekly tiles read. */
export const landingJobs = (db: Db) =>
  db.from("jobs")
    .select("source, title, company_name, company_domain, city, job_type, disciplines, terms, posted_at, first_seen_at, list_seen_at, is_repost")
    .eq("is_active", true)
    .limit(5000);
