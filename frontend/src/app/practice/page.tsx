import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import PracticeView from "./PracticeView";

export const metadata: Metadata = { title: "Interview practice | Trackr" };

export default async function PracticePage() {
  const supabase = await createClient();
  const [{ data: questions }, { data: answers }, { data: profile }] = await Promise.all([
    supabase.from("practice_questions").select("id, category, discipline, prompt").order("id"),
    supabase.from("practice_answers").select("id, question_id, answer, feedback, created_at").order("created_at", { ascending: false }).limit(50),
    supabase.from("profiles").select("feed_defaults").maybeSingle(),
  ]);
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-medium text-slate-950">Interview practice</h1>
      <p className="mt-1 text-sm text-slate-600">Answer out loud first, then write it down. Your answers stay private to you.</p>
      <PracticeView questions={questions ?? []} answers={answers ?? []} field={new URLSearchParams(profile?.feed_defaults ?? "").get("discipline")?.split(",")[0] ?? null} />
    </main>
  );
}
