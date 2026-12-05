import type { Metadata } from "next";
import { safeNextPath } from "@/lib/safe-redirect";
import OnboardingWizard from "./OnboardingWizard";

export const metadata: Metadata = { title: "Set up | Trackr", robots: { index: false } };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ next?: string; answers?: string }> }) {
  const { next, answers } = await searchParams;
  // ?answers=1 (from Profile) edits the application answers; otherwise it's the short first-run setup.
  return <OnboardingWizard next={safeNextPath(next)} answers={answers === "1"} />;
}
