import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";
import { isEnabled } from "../flags";
import { FIRST_WIN_FLAG } from "../first-win";

type Db = SupabaseClient<Database>;

const head = { count: "exact", head: true } as const;

export const countResumeBullets = (db: Db) => db.from("resume_bullets").select("id", head);
export const countPushSubscriptions = (db: Db) => db.from("push_subscriptions").select("id", head);
export const countApiTokens = (db: Db) => db.from("api_tokens").select("id", head);
export const aiUsageSince = (db: Db, since: string) => db.from("ai_usage").select("created_at").gt("created_at", since);
export const myStreak = (db: Db) => db.rpc("my_streak").maybeSingle();
export const leaderboardWeek = (db: Db) => db.rpc("leaderboard_week");
export const countSurveyAnswers = (db: Db) => db.from("survey_responses").select("user_id", head);
export const countSurveyDismissals = (db: Db) => db.from("events").select("id", head).eq("name", "survey_dismissed");

/**
 * True for a first-win student who finished that onboarding and hasn't answered or dismissed "How you found us".
 * Keyed on the onboarding_done event so students who joined before the flag never get a surprise prompt;
 * the dismissal is an event too, so it follows the account across devices.
 */
export async function heardPromptDue(db: Db, userId: string): Promise<boolean> {
  if (!(await isEnabled(db, FIRST_WIN_FLAG, userId))) return false;
  const [{ data: done }, { count: dismissed }, { data: src }] = await Promise.all([
    db.from("events").select("id").eq("name", "onboarding_done").eq("props->>variant", "first_win").limit(1),
    db.from("events").select("id", head).eq("name", "heard_prompt_dismissed"),
    db.from("signup_sources").select("heard_from").maybeSingle(),
  ]);
  return (done?.length ?? 0) > 0 && (dismissed ?? 0) === 0 && !src?.heard_from;
}
