import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

type Db = SupabaseClient<Database>;

export const listHomeApplications = (db: Db) =>
  db.from("applications").select("id, job_id, company_name, role_title, status, deadline_at, applied_at, created_at");
export const listWishlist = (db: Db) =>
  db.from("applications")
    .select("id, job_id, company_name, role_title, deadline_at, created_at")
    .eq("status", "wishlist")
    .order("deadline_at", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false });
export const trackedJobIdsAmong = (db: Db, jobIds: string[]) => db.from("applications").select("job_id").in("job_id", jobIds);
export const firstApplicationIdForJob = (db: Db, jobId: string) => db.from("applications").select("id").eq("job_id", jobId).limit(1);
export const applicationIdForJob = (db: Db, jobId: string) => db.from("applications").select("id").eq("job_id", jobId).maybeSingle();
