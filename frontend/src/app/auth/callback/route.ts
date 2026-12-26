import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { completeSignIn } from "@/lib/auth/complete-sign-in";

// Handles both the OAuth (?code=) and magic-link PKCE redirects.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const done = await completeSignIn(supabase, (n) => request.cookies.get(n)?.value, searchParams.get("next"));
      const response = NextResponse.redirect(`${origin}${done.redirect}`);
      done.clearCookies.forEach((n) => response.cookies.delete(n));
      return response;
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth`);
}
