import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "./database.types";
import { SEEN_COOKIE } from "@/lib/referral";

// Routes that require a signed-in user. The landing page and /discover stay public.
const PROTECTED_PREFIXES = ["/home", "/board", "/profile", "/settings", "/resume", "/feedback", "/onboarding", "/practice", "/apply"];

function isProtected(pathname: string) {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function hasSupabaseAuthCookie(cookies: ReadonlyArray<{ name: string }>): boolean {
  return cookies.some((c) => c.name.startsWith("sb-"));
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  // Anonymous traffic on public routes has no session to refresh; skip Supabase client creation and auth round-trip.
  if (!isProtected(request.nextUrl.pathname) && !hasSupabaseAuthCookie(request.cookies.getAll())) {
    return response;
  }

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Do not run code between createServerClient and getUser(): it refreshes the session.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Retention metric: record one active day per user, at most one database write per browser per day.
  if (user) {
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
    if (request.cookies.get(SEEN_COOKIE)?.value !== today) {
      await supabase.rpc("touch_activity");
      response.cookies.set(SEEN_COOKIE, today, { maxAge: 86_400, httpOnly: true, sameSite: "lax", secure: true, path: "/" });
    }
  }

  if (!user && isProtected(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", request.nextUrl.pathname);
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  // The landing page is for signed-out visitors; doing this here lets the page itself be cached.
  if (user && request.nextUrl.pathname === "/") {
    const redirect = NextResponse.redirect(new URL("/home", request.url));
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  return response;
}
