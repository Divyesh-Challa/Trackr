import { createClient } from "../supabase/client";

export const amIPro = () => createClient().rpc("am_i_pro");
export const savePushSubscription = (sub: { endpoint: string; p256dh: string; auth: string }) =>
  createClient().from("push_subscriptions").upsert(sub, { onConflict: "endpoint", ignoreDuplicates: true });
export const deletePushSubscription = (endpoint: string) => createClient().from("push_subscriptions").delete().eq("endpoint", endpoint);
