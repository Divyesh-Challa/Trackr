import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

/** The co-op term a posting is for (e.g. "S2027"), or null when unknown. Safe to call from the browser. */
export const fetchJobTerm = (db: SupabaseClient<Database>, id: string) =>
  db.from("jobs").select("term").eq("id", id).maybeSingle();
