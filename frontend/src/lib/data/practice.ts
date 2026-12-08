import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

type Db = SupabaseClient<Database>;

export const practiceQuestions = (db: Db) => db.from("practice_questions").select("id, category, discipline, prompt").order("id");
export const questionPrompts = (db: Db) => db.from("practice_questions").select("id, prompt, category").order("id");
export const recentPracticeAnswers = (db: Db) =>
  db.from("practice_answers").select("id, question_id, answer, feedback, created_at").order("created_at", { ascending: false }).limit(50);
export const answeredQuestionIds = (db: Db) => db.from("practice_answers").select("question_id");
export const practiceAnswerTimes = (db: Db, since: string) => db.from("practice_answers").select("created_at").gt("created_at", since);
