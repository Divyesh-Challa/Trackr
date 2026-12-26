import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { safeNextPath } from "@/lib/safe-redirect";
import { REF_COOKIE, SRC_COOKIE } from "@/lib/referral";

/** The slice of the Supabase server client the completion uses, so a test can hand it a stand-in. */
export type SignInDb = Pick<SupabaseClient<Database>, "rpc" | "from">;

export interface SignInResult {
  /** Same-origin path to send the person to. */
  redirect: string;
  /** Cookies the sign-in has used up; the caller deletes them from its response. */
  clearCookies: string[];
}

/**
 * Everything that must happen once, right after a session exists, whichever way the person signed in:
 * claim the invite link, record where the account came from, and send first-timers to setup.
 * Google ID-token and email-code sign-ins finish in the browser and never reach /auth/callback,
 * so /auth/complete and /auth/callback both call this one function.
 */
export async function completeSignIn(
  db: SignInDb,
  cookie: (name: string) => string | undefined,
  nextParam: string | null | undefined
): Promise<SignInResult> {
  const next = safeNextPath(nextParam);
  const clearCookies: string[] = [];

  // The database ignores both calls for accounts older than a day, so a later sign-in is harmless.
  const ref = cookie(REF_COOKIE);
  if (ref) {
    await db.rpc("claim_referral", { p_code: ref });
    clearCookies.push(REF_COOKIE);
  }
  const src = cookie(SRC_COOKIE);
  if (src) {
    const q = new URLSearchParams(src);
    await db.rpc("record_signup_source", {
      p_source: q.get("s") ?? "", p_medium: q.get("m") ?? "", p_campaign: q.get("c") ?? "",
      p_referrer: q.get("r") ?? "", p_landing: q.get("p") ?? "",
    });
    clearCookies.push(SRC_COOKIE);
  }

  const { data: setup } = await db.from("application_profiles").select("onboarded_at").maybeSingle();
  const redirect =
    !setup?.onboarded_at && !next.startsWith("/onboarding") ? `/onboarding?next=${encodeURIComponent(next)}` : next;
  return { redirect, clearCookies };
}
