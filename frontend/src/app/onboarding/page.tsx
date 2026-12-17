import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { isEnabled } from "@/lib/flags";
import { FIRST_WIN_FLAG } from "@/lib/first-win";
import { safeNextPath } from "@/lib/safe-redirect";
import OnboardingWizard from "./OnboardingWizard";

export const metadata: Metadata = { title: "Set up | Trackr", robots: { index: false } };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ next?: string; answers?: string }> }) {
  const { next, answers } = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  // ?answers=1 (from Profile) edits the application answers; otherwise it's the first-run setup, which half the students see as first-win onboarding.
  const firstWin = answers !== "1" && Boolean(auth.user) && (await isEnabled(supabase, FIRST_WIN_FLAG, auth.user!.id));
  return <OnboardingWizard next={safeNextPath(next)} answers={answers === "1"} firstWin={firstWin} />;
}
