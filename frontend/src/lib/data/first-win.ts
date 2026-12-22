import { createClient } from "../supabase/client";

/** The board row for a saved job, when saving it again hit the one-row-per-job rule. */
export async function applicationIdForJob(jobId: string): Promise<string | null> {
  const { data } = await createClient().from("applications").select("id").eq("job_id", jobId).maybeSingle();
  return data?.id ?? null;
}
