import { createClient } from "../supabase/client";

/** True once the setup wizard is done and the welcome tour hasn't been seen. Finishing setup stamps it seen, so only accounts older than the resume-first setup reach it. */
export async function tourDue() {
  const db = createClient();
  const [{ data: p }, { data: a }] = await Promise.all([
    db.from("profiles").select("toured_at").maybeSingle(),
    db.from("application_profiles").select("onboarded_at").maybeSingle(),
  ]);
  return Boolean(a?.onboarded_at) && p != null && p.toured_at == null;
}
