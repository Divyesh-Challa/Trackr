export type CheckStatus = "ok" | "error";

export interface HealthResult {
  ok: boolean;
  checks: {
    postgres: CheckStatus;
    auth: CheckStatus;
  };
}

export interface HealthOptions {
  supabaseUrl?: string;
  publishableKey?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 5_000;

function normalizeSupabaseUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return trimmed;
  } catch {
    return null;
  }
}

async function probe(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<CheckStatus> {
  try {
    const res = await fetchImpl(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    // Drain/cancel the unread body so undici releases the keep-alive socket immediately.
    await res.body?.cancel().catch(() => {});
    return res.ok ? "ok" : "error";
  } catch {
    return "error";
  }
}

/**
 * Verifies Supabase Postgres (via PostgREST) and Auth (via GoTrue /health) reachability
 * using only the public publishable key so /api/health stays unauthenticated and returns no PII.
 */
export async function checkHealth(options: HealthOptions = {}): Promise<HealthResult> {
  const supabaseUrl = normalizeSupabaseUrl(
    options.supabaseUrl !== undefined ? options.supabaseUrl : process.env.NEXT_PUBLIC_SUPABASE_URL,
  );
  const publishableKey = (
    options.publishableKey !== undefined
      ? options.publishableKey
      : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  )?.trim();

  if (!supabaseUrl || !publishableKey) {
    return { ok: false, checks: { postgres: "error", auth: "error" } };
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;

  const [postgres, auth] = await Promise.all([
    // HEAD + limit=1 hits Postgres through PostgREST without returning row data or running a full count.
    probe(
      `${supabaseUrl}/rest/v1/jobs?select=id&limit=1`,
      {
        method: "HEAD",
        headers: {
          apikey: publishableKey,
          Authorization: `Bearer ${publishableKey}`,
        },
      },
      timeoutMs,
      fetchImpl,
    ),
    probe(
      `${supabaseUrl}/auth/v1/health`,
      {
        method: "GET",
        headers: {
          apikey: publishableKey,
        },
      },
      timeoutMs,
      fetchImpl,
    ),
  ]);

  return {
    ok: postgres === "ok" && auth === "ok",
    checks: { postgres, auth },
  };
}
