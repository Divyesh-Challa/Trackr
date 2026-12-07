"use server";

import { createClient } from "@/lib/supabase/server";

export type LoopCounts = { find: number; apply: number; track: number; streak: number };

/** The numbers on the stage tabs: roles new in 24h, roles waiting on your wishlist, applications still in play. */
export async function loopCounts(): Promise<LoopCounts | null> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const [pulse, streak, apps] = await Promise.all([
    supabase.rpc("feed_pulse").single(),
    supabase.rpc("my_streak").maybeSingle(),
    supabase.from("applications").select("status").eq("user_id", auth.user.id),
  ]);
  const rows = apps.data ?? [];
  return {
    find: pulse.data?.new_today ?? 0,
    apply: rows.filter((a) => a.status === "wishlist").length,
    track: rows.filter((a) => a.status === "applied" || a.status === "oa" || a.status === "interviewing" || a.status === "offer").length,
    streak: streak.data?.current_days ?? 0,
  };
}
