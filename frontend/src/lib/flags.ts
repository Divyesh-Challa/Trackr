import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

/** FNV-1a hash of `key:userId`, mapped to 0..99. Stable per (key, user) and independent across keys. */
export function bucketFor(key: string, userId: string): number {
  const s = `${key}:${userId}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // Final avalanche so similar inputs spread evenly.
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) % 100;
}

export type FlagRow = { enabled: boolean; rollout_percent: number };

/** Pure decision: an override wins; else enabled and (100% rollout or the user's bucket is inside it). */
export function decide(flag: FlagRow | null | undefined, override: boolean | null | undefined, key: string, userId?: string | null): boolean {
  if (override !== null && override !== undefined) return override;
  if (!flag || !flag.enabled) return false;
  if (flag.rollout_percent >= 100) return true;
  if (!userId) return false;
  return bucketFor(key, userId) < flag.rollout_percent;
}

/** Whether a flag is on. Pass the user's id to apply overrides and partial rollouts; anonymous callers only see 100% flags. */
export async function isEnabled(db: Db, key: string, userId?: string | null): Promise<boolean> {
  const { data: flag } = await db.from("feature_flags").select("enabled, rollout_percent").eq("key", key).maybeSingle();
  let override: boolean | null = null;
  if (userId && flag) {
    const { data } = await db.from("feature_flag_overrides").select("enabled").eq("key", key).eq("user_id", userId).maybeSingle();
    override = data?.enabled ?? null;
  }
  return decide(flag, override, key, userId);
}
