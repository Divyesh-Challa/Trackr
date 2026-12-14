import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, dynamic, runtime } from "@/app/api/health/route";
import { checkHealth } from "@/lib/health";
import { config as middlewareConfig } from "@/middleware";

const TEST_URL = "https://project-ref.supabase.co";
const TEST_KEY = "sb_publishable_test_key_value";

describe("GET /api/health (TRL-8 part 3: unauthenticated uptime probe)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("forces dynamic nodejs execution and excludes /api/health from auth middleware", () => {
    expect(runtime).toBe("nodejs");
    expect(dynamic).toBe("force-dynamic");

    const pattern = new RegExp(`^${middlewareConfig.matcher[0]}$`);
    expect(pattern.test("/api/health")).toBe(false);
    expect(pattern.test("/api/health/")).toBe(false);
    expect(pattern.test("/board")).toBe(true);
    expect(pattern.test("/api/billing/checkout")).toBe(true);
  });

  it("returns 200 with Cache-Control: no-store and no secrets or PII when Postgres and Auth respond 200", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", `${TEST_URL}/`);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", TEST_KEY);

    const calls: { url: string; method?: string; headers: Headers }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        calls.push({ url, method: init?.method, headers: new Headers(init?.headers) });
        if (url === `${TEST_URL}/rest/v1/jobs?select=id&limit=1` && init?.method === "HEAD") {
          return new Response(null, { status: 200 });
        }
        if (url === `${TEST_URL}/auth/v1/health` && init?.method === "GET") {
          return new Response(JSON.stringify({ version: "v2.170.0", name: "GoTrue" }), { status: 200 });
        }
        return new Response("unexpected", { status: 404 });
      }),
    );

    const res = await GET();
    const rawBody = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(JSON.parse(rawBody)).toEqual({
      status: "ok",
      checks: { postgres: "ok", auth: "ok" },
    });
    expect(rawBody).not.toContain(TEST_URL);
    expect(rawBody).not.toContain(TEST_KEY);
    expect(rawBody).not.toContain("GoTrue");

    expect(calls).toHaveLength(2);
    const pgCall = calls.find((c) => c.url.includes("/rest/v1/jobs"));
    const authCall = calls.find((c) => c.url.includes("/auth/v1/health"));
    expect(pgCall?.headers.get("apikey")).toBe(TEST_KEY);
    expect(pgCall?.headers.get("authorization")).toBe(`Bearer ${TEST_KEY}`);
    expect(authCall?.headers.get("apikey")).toBe(TEST_KEY);
  });

  it("returns 503 with Cache-Control: no-store when Postgres fails while Auth succeeds, without leaking upstream error text", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", TEST_URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", TEST_KEY);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/rest/v1/jobs")) {
          return new Response("FATAL: password authentication failed for user postgres", { status: 503 });
        }
        return new Response("ok", { status: 200 });
      }),
    );

    const res = await GET();
    const rawBody = await res.text();

    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(JSON.parse(rawBody)).toEqual({
      status: "error",
      checks: { postgres: "error", auth: "ok" },
    });
    expect(rawBody).not.toContain("FATAL");
    expect(rawBody).not.toContain("password");
    expect(rawBody).not.toContain(TEST_URL);
    expect(rawBody).not.toContain(TEST_KEY);
  });

  it("returns 503 when Auth throws a network error or timeout, without leaking exception details", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", TEST_URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", TEST_KEY);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/rest/v1/jobs")) {
          return new Response(null, { status: 200 });
        }
        throw new Error(`connect ECONNREFUSED ${TEST_URL}/auth/v1/health`);
      }),
    );

    const res = await GET();
    const rawBody = await res.text();

    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(JSON.parse(rawBody)).toEqual({
      status: "error",
      checks: { postgres: "ok", auth: "error" },
    });
    expect(rawBody).not.toContain("ECONNREFUSED");
    expect(rawBody).not.toContain(TEST_URL);
  });

  it("returns 503 without calling fetch when Supabase env vars are missing or invalid", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const missing = await GET();
    expect(missing.status).toBe(503);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    expect(await missing.json()).toEqual({
      status: "error",
      checks: { postgres: "error", auth: "error" },
    });

    const invalid = await checkHealth({
      supabaseUrl: "not-a-url",
      publishableKey: TEST_KEY,
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    expect(invalid).toEqual({ ok: false, checks: { postgres: "error", auth: "error" } });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
