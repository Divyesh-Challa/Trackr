import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/safe-redirect";
import SetupFlow from "./SetupFlow";

export const metadata: Metadata = { title: "Set up | Trackr", robots: { index: false } };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ next?: string; answers?: string }> }) {
  const { next, answers } = await searchParams;
  // Profile's answers editor used to be this page with ?answers=1; it has its own route so the full-screen setup frame doesn't wrap it.
  if (answers === "1") redirect(`/onboarding/answers${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  return <SetupFlow next={safeNextPath(next)} />;
}
