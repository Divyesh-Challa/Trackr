import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { REF_COOKIE, SRC_COOKIE } from "@/lib/referral";

export async function middleware(request: NextRequest) {
  const response = await updateSession(request);
  // An invite link (/?ref=<code>): remember the code until sign-in, where the shared sign-in completion claims it.
  const ref = request.nextUrl.searchParams.get("ref")?.toLowerCase();
  if (ref && /^[a-z0-9]{8}$/.test(ref)) {
    response.cookies.set(REF_COOKIE, ref, { maxAge: 30 * 86_400, httpOnly: true, sameSite: "lax", secure: true, path: "/" });
  }
  // First touch only: which campaign or outside site brought this browser here.
  if (!request.cookies.has(SRC_COOKIE)) {
    const q = request.nextUrl.searchParams;
    let referrer = "";
    try {
      const host = new URL(request.headers.get("referer") ?? "").host;
      if (host !== request.nextUrl.host) referrer = host;
    } catch {}
    if (q.get("utm_source") || referrer) {
      const src = new URLSearchParams({
        s: q.get("utm_source") ?? "", m: q.get("utm_medium") ?? "", c: q.get("utm_campaign") ?? "",
        r: referrer, p: request.nextUrl.pathname,
      });
      response.cookies.set(SRC_COOKIE, src.toString().slice(0, 600), { maxAge: 30 * 86_400, httpOnly: true, sameSite: "lax", secure: true, path: "/" });
    }
  }
  return response;
}

export const config = {
  matcher: [
    // Exclude static assets, image optimisation, feeds, and stateless/token-authed endpoints so they never run session middleware.
    "/((?!_next/static|_next/image|favicon\\.ico|sw\\.js|api/stripe/webhook(?:/|$)|api/cron(?:/|$)|api/v1(?:/|$)|api/mcp(?:/|$)|api/health(?:/|$)|sitemap\\.xml$|robots\\.txt$|blog/feed\\.xml$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
