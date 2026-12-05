import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { REF_COOKIE } from "@/lib/referral";

export async function middleware(request: NextRequest) {
  const response = await updateSession(request);
  // An invite link (/?ref=<code>): remember the code until sign-in, where the auth callback claims it.
  const ref = request.nextUrl.searchParams.get("ref")?.toLowerCase();
  if (ref && /^[a-z0-9]{8}$/.test(ref)) {
    response.cookies.set(REF_COOKIE, ref, { maxAge: 30 * 86_400, httpOnly: true, sameSite: "lax", secure: true, path: "/" });
  }
  return response;
}

export const config = {
  matcher: [
    // Everything except static assets and image optimisation.
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
