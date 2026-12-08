import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

type Db = SupabaseClient<Database>;

export const hiringNow = (db: Db, limit: number) => db.rpc("hiring_now", { p_limit: limit });
export const companyIndex = (db: Db) => db.rpc("company_index");
export const companyProfile = (db: Db, slug: string) => db.rpc("company_profile", { p_slug: slug });
