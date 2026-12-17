import { describe, expect, it, vi } from "vitest";
import { normalizePublicFeedFilters, parseFeedParams, publicFeedCacheKey } from "@/lib/feed";

const { mockCreatePublicClient, mockCreateClient } = vi.hoisted(() => ({
  mockCreatePublicClient: vi.fn(),
  mockCreateClient: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createPublicClient: mockCreatePublicClient,
  createClient: mockCreateClient,
}));

describe("public discover cache keys", () => {
  it("collapses bare /discover, default values, and tracking params onto one cache key", () => {
    const bare = publicFeedCacheKey(parseFeedParams({}));
    expect(bare).toBe("default");
    expect(publicFeedCacheKey(parseFeedParams({ all: "1", utm_source: "reddit", ref: "abcd1234" }))).toBe(bare);
    expect(publicFeedCacheKey(parseFeedParams({ page: "1", sort: "recommended" }))).toBe(bare);
  });

  it("normalizes multi-value filter order, duplicates, legacy remote=1, and search spacing", () => {
    const a = publicFeedCacheKey(
      parseFeedParams({
        province: "ON,BC,ON",
        city: "Waterloo,Toronto,Waterloo",
        skill: "TypeScript,React,TypeScript",
        term: "S2027,W2027",
        discipline: "software,data_ml",
        remote: "1",
        q: "  backend   intern ",
      }),
    );
    const b = publicFeedCacheKey(
      parseFeedParams({
        province: "BC,ON",
        city: "Toronto,Waterloo",
        skill: "React,TypeScript",
        term: "W2027,S2027",
        discipline: "data_ml,software",
        mode: "remote",
        q: "backend intern",
      }),
    );
    expect(a).toBe(b);
    expect(a).toContain("province=BC%2CON");
    expect(a).toContain("mode=remote");
    expect(a).toContain("q=backend+intern");
  });

  it("keeps distinct filter combinations and Postgres websearch case separate", () => {
    const page2 = publicFeedCacheKey(parseFeedParams({ page: "2" }));
    const page3 = publicFeedCacheKey(parseFeedParams({ page: "3" }));
    expect(page2).not.toBe(page3);

    const recent = publicFeedCacheKey(parseFeedParams({ sort: "recent" }));
    const trending = publicFeedCacheKey(parseFeedParams({ sort: "trending" }));
    expect(recent).not.toBe(trending);

    const pay25 = publicFeedCacheKey(parseFeedParams({ pay: "25" }));
    const pay30 = publicFeedCacheKey(parseFeedParams({ pay: "30" }));
    expect(pay25).not.toBe(pay30);

    // Uppercase OR is a websearch_to_tsquery operator, so normalization preserves case.
    const boolOr = normalizePublicFeedFilters(parseFeedParams({ q: "React OR Vue" }));
    expect(boolOr.q).toBe("React OR Vue");
    expect(publicFeedCacheKey(parseFeedParams({ q: "React OR Vue" }))).not.toBe(
      publicFeedCacheKey(parseFeedParams({ q: "React or Vue" })),
    );
  });
});

describe("sitemap public client and revalidation", () => {
  it("exports revalidate = 900 and queries via createPublicClient without cookie auth", async () => {
    const mockFrom = vi.fn((table: string) => {
      if (table === "jobs") {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({
                  data: [{ id: "11111111-1111-1111-1111-111111111111", updated_at: "2026-12-01T00:00:00Z" }],
                }),
              }),
            }),
          }),
        };
      }
      return {
        select: async () => ({ data: [{ month: "2026-11-01", built_at: "2026-12-01T00:00:00Z" }] }),
      };
    });
    const mockRpc = vi.fn(async () => ({
      data: [{ slug: "fixture-labs", open_count: 2, last_seen: "2026-12-01T00:00:00Z" }],
    }));
    mockCreatePublicClient.mockReturnValue({ from: mockFrom, rpc: mockRpc });

    const mod = await import("@/app/sitemap");
    expect(mod.revalidate).toBe(900);

    const entries = await mod.default();
    expect(mockCreatePublicClient).toHaveBeenCalledTimes(1);
    expect(mockCreateClient).not.toHaveBeenCalled();
    expect(entries.some((e) => e.url.endsWith("/discover/11111111-1111-1111-1111-111111111111"))).toBe(true);
    expect(entries.some((e) => e.url.endsWith("/companies/fixture-labs"))).toBe(true);
  });
});
