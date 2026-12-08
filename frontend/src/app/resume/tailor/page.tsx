import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { applicationIdForJob } from "@/lib/data/applications";
import { getJob } from "@/lib/feed";
import TailorStudio from "@/components/resume/TailorStudio";

export const metadata: Metadata = { title: "Tailor studio | Trackr", robots: { index: false } };

export default async function TailorPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const supabase = await createClient();
  const job = await getJob(supabase, (await searchParams).job ?? "");
  if (!job) notFound();
  const { data: app } = await applicationIdForJob(supabase, job.id);
  return (
    <TailorStudio
      job={{ id: job.id, role: job.role_title, company: job.company_name, skills: job.skills ?? [] }}
      trackedId={app?.id ?? null}
    />
  );
}
