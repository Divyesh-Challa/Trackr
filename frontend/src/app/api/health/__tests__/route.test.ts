import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, dynamic, runtime } from "@/app/api/health/route";
import { config as middlewareConfig } from "@/middleware";

const TEST_URL = "https://project-ref.supabase.co";
const TEST_KEY = "sb_publishable_test_key_value";

describe("GET /api/health unauthenticated uptime probe", () => {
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

  it("returns 200 with Cache-Control: no-store and no cookies when Postgres and Auth respond 200", async () => {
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

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.json()).toEqual({
      status: "ok",
      checks: { postgres: "ok", auth: "ok" },
    });

    expect(calls).toHaveLength(2);
    const pgCall = calls.find((c) => c.url.includes("/rest/v1/jobs"));
    const authCall = calls.find((c) => c.url.includes("/auth/v1/health"));
    expect(pgCall?.headers.get("apikey")).toBe(TEST_KEY);
    expect(pgCall?.headers.get("authorization")).toBeNull();
    expect(authCall?.headers.get("apikey")).toBe(TEST_KEY);
  });

  it("returns 503 with Cache-Control: no-store and logs status without URL or key when Postgres fails", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", TEST_URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", TEST_KEY);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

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

    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      status: "error",
      checks: { postgres: "error", auth: "ok" },
    });
    expect(errorLog).toHaveBeenCalledWith("[health]", "postgres", "status=503");
    const logged = JSON.stringify(errorLog.mock.calls);
    expect(logged).not.toContain(TEST_URL);
    expect(logged).not.toContain(TEST_KEY);
  });

  it("returns 503 and logs only error name without URL or key when Auth throws a network error", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", TEST_URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", TEST_KEY);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/rest/v1/jobs")) {
          return new Response(null, { status: 200 });
        }
        throw new TypeError(`connect ECONNREFUSED ${TEST_URL}/auth/v1/health`);
      }),
    );

    const res = await GET();

    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      status: "error",
      checks: { postgres: "ok", auth: "error" },
    });
    expect(errorLog).toHaveBeenCalledWith("[health]", "auth", "error=TypeError");
    const logged = JSON.stringify(errorLog.mock.calls);
    expect(logged).not.toContain(TEST_URL);
    expect(logged).not.toContain(TEST_KEY);
  });

  it("returns 503 when Supabase env vars are missing or contain an invalid URL", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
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
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledWith("[health]", "config", "missing_env");

    errorLog.mockClear();
    vi.unstubAllGlobals();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "not-a-url");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", TEST_KEY);
    const invalid = await GET();
    expect(invalid.status).toBe(503);
    expect(invalid.headers.get("cache-control")).toBe("no-store");
    expect(await invalid.json()).toEqual({
      status: "error",
      checks: { postgres: "error", auth: "error" },
    });
    expect(errorLog).toHaveBeenCalledWith("[health]", "postgres", "error=TypeError");
    expect(errorLog).toHaveBeenCalledWith("[health]", "auth", "error=TypeError");
  });
});
