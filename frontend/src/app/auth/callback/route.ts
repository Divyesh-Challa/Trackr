import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-redirect";
import { REF_COOKIE, SRC_COOKIE } from "@/lib/referral";

// Handles both the OAuth (?code=) and magic-link PKCE redirects.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Signed up through an invite link: record it (the database ignores accounts older than a day).
      const ref = request.cookies.get(REF_COOKIE)?.value;
      if (ref) await supabase.rpc("claim_referral", { p_code: ref });
      // Where a new account came from (ignored by the database for accounts older than a day).
      const src = request.cookies.get(SRC_COOKIE)?.value;
      if (src) {
        const q = new URLSearchParams(src);
        await supabase.rpc("record_signup_source", {
          p_source: q.get("s") ?? "", p_medium: q.get("m") ?? "", p_campaign: q.get("c") ?? "",
          p_referrer: q.get("r") ?? "", p_landing: q.get("p") ?? "",
        });
      }
      // First sign-in: set up the application profile before anything else.
      const { data: setup } = await supabase.from("application_profiles").select("onboarded_at").maybeSingle();
      const response = NextResponse.redirect(
        !setup?.onboarded_at && !next.startsWith("/onboarding")
          ? `${origin}/onboarding?next=${encodeURIComponent(next)}`
          : `${origin}${next}`
      );
      if (ref) response.cookies.delete(REF_COOKIE);
      if (src) response.cookies.delete(SRC_COOKIE);
      return response;
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth`);
}
