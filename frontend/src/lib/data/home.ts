import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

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
