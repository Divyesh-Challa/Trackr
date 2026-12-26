import { createServerClient } from "@supabase/ssr";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { cookies } from "next/headers";
import type { Database } from "./database.types";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from a Server Component; middleware refreshes the session instead.
          }
        },
      },
    }
  );
}

/**
 * How long one read may wait for Supabase during `next build`. Next.js fails a page that takes
 * over 60 s to prerender, and the sitemap waits on two reads in a row, so a hung database must
 * give up well inside that.
 */
export const BUILD_READ_TIMEOUT_MS = 10_000;

/** Anonymous client that reads no cookies, so pages using it can be cached and served to everyone. */
export function createPublicClient() {
  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: { getAll: () => [], setAll() {} },
      // Build only: a timed-out read returns an error, every prerendered page already renders its
      // fallback for that, so a database outage cannot block a deploy. At runtime a hung ISR
      // regeneration keeps serving the stale page, which beats caching the fallback over it.
      // db.timeout, not AbortSignal.timeout in a custom fetch: PostgREST retries a TimeoutError
      // three times, but not the AbortError that db.timeout raises.
      db: { timeout: process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD ? BUILD_READ_TIMEOUT_MS : undefined },
    }
  );
}
