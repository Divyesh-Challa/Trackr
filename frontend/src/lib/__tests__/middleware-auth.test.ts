import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockGetUser, mockRpc, mockCreateServerClient } = vi.hoisted(() => {
  const mockGetUser = vi.fn();
  const mockRpc = vi.fn();
  const mockCreateServerClient = vi.fn(() => ({
    auth: { getUser: mockGetUser },
    rpc: mockRpc,
  }));
  return { mockGetUser, mockRpc, mockCreateServerClient };
});

vi.mock("@supabase/ssr", () => ({
  createServerClient: mockCreateServerClient,
}));

import { config as middlewareConfig } from "@/middleware";
import { hasSupabaseAuthCookie, updateSession } from "@/lib/supabase/middleware";

describe("middleware matcher and anonymous auth short-circuiting", () => {
  afterEach(() => {
    mockGetUser.mockReset();
    mockRpc.mockReset();
    mockCreateServerClient.mockClear();
  });

  it("excludes stateless API endpoints, webhooks, crons, and XML/text feeds from middleware", () => {
    const pattern = new RegExp(`^${middlewareConfig.matcher[0]}$`);

    const excluded = [
      "/api/stripe/webhook",
      "/api/stripe/webhook/",
      "/api/cron/digest",
      "/api/v1/jobs",
      "/api/v1/applications/123",
      "/api/mcp",
      "/api/mcp/tools",
      "/api/health",
      "/api/health/",
      "/sitemap.xml",
      "/robots.txt",
      "/blog/feed.xml",
    ];
    for (const path of excluded) {
      expect(pattern.test(path), `expected ${path} to be excluded`).toBe(false);
    }

    const included = [
      "/",
      "/discover",
      "/discover/00000000-0000-0000-0000-000000000000",
      "/board",
      "/home",
      "/api/billing/checkout",
      "/blog",
      "/blog/how-we-count",
    ];
    for (const path of included) {
      expect(pattern.test(path), `expected ${path} to match middleware`).toBe(true);
    }
  });

  it("detects sb-* auth cookies and ignores unrelated cookies", () => {
    expect(hasSupabaseAuthCookie([])).toBe(false);
    expect(hasSupabaseAuthCookie([{ name: "trackr_ref" }, { name: "trackr_src" }, { name: "discover_seen_at" }])).toBe(false);
    expect(hasSupabaseAuthCookie([{ name: "sb-127-auth-token" }])).toBe(true);
    expect(hasSupabaseAuthCookie([{ name: "trackr_ref" }, { name: "sb-proj-auth-token.0" }])).toBe(true);
  });

  it("skips createServerClient and getUser on public routes when no sb-* cookie is present", async () => {
    for (const path of ["/", "/discover", "/discover/abc", "/companies", "/guide"]) {
      const req = new NextRequest(`https://trackr.test${path}`, {
        headers: { cookie: "trackr_ref=abcd1234; trackr_src=s%3Dreddit" },
      });
      const res = await updateSession(req);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("location"), path).toBeNull();
    }
    expect(mockCreateServerClient).not.toHaveBeenCalled();
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it("still redirects anonymous requests on protected routes to /login", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const req = new NextRequest("https://trackr.test/board");
    const res = await updateSession(req);

    expect(mockCreateServerClient).toHaveBeenCalledTimes(1);
    expect(mockGetUser).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://trackr.test/login?next=%2Fboard");
  });

  it("refreshes session and redirects signed-in visitors from / to /home when sb-* cookie is present", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mockRpc.mockResolvedValue({ data: null, error: null });

    const req = new NextRequest("https://trackr.test/", {
      headers: { cookie: "sb-demo-auth-token=fake-jwt" },
    });
    const res = await updateSession(req);

    expect(mockCreateServerClient).toHaveBeenCalledTimes(1);
    expect(mockGetUser).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith("touch_activity");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://trackr.test/home");
  });

  it("calls getUser on /discover when an sb-* cookie is present", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mockRpc.mockResolvedValue({ data: null, error: null });

    const req = new NextRequest("https://trackr.test/discover", {
      headers: { cookie: "sb-demo-auth-token.0=chunk" },
    });
    const res = await updateSession(req);

    expect(mockCreateServerClient).toHaveBeenCalledTimes(1);
    expect(mockGetUser).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });
});
