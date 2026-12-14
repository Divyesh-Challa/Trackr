export type CheckStatus = "ok" | "error";

export interface HealthResult {
  ok: boolean;
  checks: {
    postgres: CheckStatus;
    auth: CheckStatus;
  };
}

const CHECK_TIMEOUT_MS = 5_000;

async function probe(name: "postgres" | "auth", url: string, init: RequestInit): Promise<CheckStatus> {
  try {
    const res = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    // Drain/cancel the unread body so undici releases the keep-alive socket immediately.
    await res.body?.cancel().catch(() => {});
    if (!res.ok) {
      console.error("[health]", name, `status=${res.status}`);
      return "error";
    }
    return "ok";
  } catch (err) {
    const reason = err instanceof Error ? err.name : "Error";
    console.error("[health]", name, `error=${reason}`);
    return "error";
  }
}

/**
 * Verifies Supabase Postgres (via PostgREST) and Auth (via GoTrue /health) reachability
 * using only the public publishable key so /api/health stays unauthenticated and returns no PII.
 */
export async function checkHealth(): Promise<HealthResult> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!supabaseUrl || !publishableKey) {
    console.error("[health]", "config", "missing_env");
    return { ok: false, checks: { postgres: "error", auth: "error" } };
  }

  const [postgres, auth] = await Promise.all([
    // HEAD + limit=1 hits Postgres through PostgREST without returning row data or running a full count.
    probe("postgres", `${supabaseUrl}/rest/v1/jobs?select=id&limit=1`, {
      method: "HEAD",
      headers: { apikey: publishableKey },
    }),
    probe("auth", `${supabaseUrl}/auth/v1/health`, {
      method: "GET",
      headers: { apikey: publishableKey },
    }),
  ]);

  return {
    ok: postgres === "ok" && auth === "ok",
    checks: { postgres, auth },
  };
}
