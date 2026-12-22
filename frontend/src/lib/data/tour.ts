import { createClient } from "../supabase/client";
import { isEnabled } from "../flags";
import { FIRST_WIN_FLAG } from "../first-win";

/** True once the setup wizard is done and the welcome tour hasn't been seen. First-win students skip the tour. */
export async function tourDue(userId: string) {
  const db = createClient();
  const [{ data: p }, { data: a }] = await Promise.all([
    db.from("profiles").select("toured_at").maybeSingle(),
    db.from("application_profiles").select("onboarded_at").maybeSingle(),
  ]);
  const due = Boolean(a?.onboarded_at) && p != null && p.toured_at == null;
  // The flag costs two queries, so it is only read for students the tour would otherwise reach.
  return due && !(await isEnabled(db, FIRST_WIN_FLAG, userId));
}
