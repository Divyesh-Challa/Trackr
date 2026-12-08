import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

type Db = SupabaseClient<Database>;

export const getSubscription = (db: Db) =>
  db.from("subscriptions").select("status, price_lookup_key, current_period_end, cancel_at_period_end").maybeSingle();
