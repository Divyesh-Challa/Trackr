import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";
import { captureServerEvent, type Visitor } from "../analytics-server";

type Db = SupabaseClient<Database>;

export const getSubscription = (db: Db) =>
  db.from("subscriptions").select("status, price_lookup_key, current_period_end, cancel_at_period_end").maybeSingle();

/** Records the signed-in user's pricing view, and sends it to PostHog without their id. */
export async function logPricingView(db: Db, userId: string, from: string, visitor: Visitor | null) {
  const [result] = await Promise.all([
    db.from("events").insert({ user_id: userId, name: "pricing_view", props: { from } }),
    captureServerEvent("pricing_view", { from }, visitor),
  ]);
  return result;
}
