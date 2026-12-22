import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

type Db = SupabaseClient<Database>;
type LandingJobRow = Pick<Database["public"]["Tables"]["jobs"]["Row"], "source" | "title" | "company_name" | "company_domain" | "city" | "job_type" | "disciplines" | "terms" | "posted_at" | "first_seen_at" | "list_seen_at" | "is_repost">;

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
/** Pages of 1,000 because the API returns no more per request, whatever limit is asked; ordered by id so pages never overlap. An error gives no rows, so the page hides its numbers instead of showing partial ones. */
export async function landingJobs(db: Db) {
  const rows: LandingJobRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("jobs")
      .select("source, title, company_name, company_domain, city, job_type, disciplines, terms, posted_at, first_seen_at, list_seen_at, is_repost")
      .eq("is_active", true)
      .order("id")
      .range(from, from + 999);
    if (error || !data) return [];
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
