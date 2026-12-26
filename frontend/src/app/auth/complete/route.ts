import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { completeSignIn } from "@/lib/auth/complete-sign-in";

// Called by the browser right after an in-page sign-in (Google ID token, email code, password),
// which sets the session cookie without ever visiting /auth/callback.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { next?: string };
  const done = await completeSignIn(supabase, (n) => request.cookies.get(n)?.value, body.next);
  const response = NextResponse.json({ redirect: done.redirect });
  done.clearCookies.forEach((n) => response.cookies.delete(n));
  return response;
}
