import type { Metadata } from "next";
import { safeNextPath } from "@/lib/safe-redirect";
import AnswersWizard from "./AnswersWizard";

export const metadata: Metadata = { title: "Application answers | Trackr", robots: { index: false } };

export default async function AnswersPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <AnswersWizard next={safeNextPath(next)} />;
}
