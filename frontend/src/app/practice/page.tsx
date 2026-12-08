import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { GUIDES } from "@/lib/blog";
import PracticeView from "./PracticeView";

export const metadata: Metadata = { title: "Interview practice | Trackr" };

export default async function PracticePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const supabase = await createClient();
  const [{ data: questions }, { data: answers }, { data: all }, { data: profile }] = await Promise.all([
    supabase.from("practice_questions").select("id, category, discipline, prompt").order("id"),
    supabase.from("practice_answers").select("id, question_id, answer, feedback, created_at").order("created_at", { ascending: false }).limit(50),
    supabase.from("practice_answers").select("question_id"),
    supabase.from("profiles").select("feed_defaults").maybeSingle(),
  ]);
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-title text-slate-950">Interview practice</h1>
      <p className="mt-1 text-sm text-slate-600">Answer out loud first, then write it down. Your answers stay private to you.</p>
      <PracticeView
        questions={questions ?? []}
        answers={answers ?? []}
        answeredIds={(all ?? []).map((a) => a.question_id)}
        day={Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 864e5)}
        guides={GUIDES.map(({ slug, title, description }) => ({ slug, title, description }))}
        initialTab={tab === "prep" || tab === "guides" ? tab : "today"}
        field={new URLSearchParams(profile?.feed_defaults ?? "").get("discipline")?.split(",")[0] ?? null} />
    </main>
  );
}
