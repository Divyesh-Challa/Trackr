import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;

vi.mock("server-only", () => ({}));

const { mockCreateClient, mockGetSubscription, mockProfileTimezone, mockHeaders, mockCaptureServerEvent } = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockGetSubscription: vi.fn(),
  mockProfileTimezone: vi.fn(),
  mockHeaders: vi.fn(),
  mockCaptureServerEvent: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("@/lib/data/billing", async () => {
  const actual = await vi.importActual<typeof import("@/lib/data/billing")>("@/lib/data/billing");
  return { ...actual, getSubscription: mockGetSubscription };
});
vi.mock("@/lib/data/profiles", () => ({ profileTimezone: mockProfileTimezone }));
vi.mock("next/headers", () => ({ headers: mockHeaders }));
vi.mock("@/lib/analytics-server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/analytics-server")>("@/lib/analytics-server");
  return { ...actual, captureServerEvent: mockCaptureServerEvent };
});

const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

function signedInClient(eventsInsert = vi.fn().mockResolvedValue({ error: null })) {
  return {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user_1" } } }) },
    from: vi.fn((table: string) => {
      if (table !== "events") throw new Error(`unexpected table ${table}`);
      return { insert: eventsInsert };
    }),
  };
}

import PricingPage from "../page";

describe("/pricing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("says a cancelled trial ends on its date instead of naming a first charge", async () => {
    mockHeaders.mockResolvedValue(new Headers());
    mockCreateClient.mockResolvedValue(signedInClient());
    mockGetSubscription.mockResolvedValue({
      data: {
        status: "trialing",
        price_lookup_key: "trackr_pro_term",
        current_period_end: "2026-12-18T02:30:00.000Z",
        cancel_at_period_end: true,
      },
    });
    mockProfileTimezone.mockResolvedValue({ data: { timezone: "America/Regina" } });

    const html = renderToStaticMarkup(await PricingPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("You&#x27;re on the free trial · ends December 17, 2026");
  });

  // Intent (server events to PostHog): pricing_view reaches PostHog cookieless like the browser's events, with no user id.
  it("sends pricing_view to PostHog with where the visitor came from and their request, and no user id", async () => {
    mockHeaders.mockResolvedValue(new Headers({ "cf-connecting-ip": "203.0.113.9", "user-agent": CHROME_MAC, host: "trackrjobs.ca" }));
    const eventsInsert = vi.fn().mockResolvedValue({ error: null });
    mockCreateClient.mockResolvedValue(signedInClient(eventsInsert));
    mockGetSubscription.mockResolvedValue({ data: null });

    await PricingPage({ searchParams: Promise.resolve({}) });

    expect(eventsInsert).toHaveBeenCalledWith({ user_id: "user_1", name: "pricing_view", props: { from: "direct" } });
    expect(mockCaptureServerEvent).toHaveBeenCalledTimes(1);
    expect(mockCaptureServerEvent).toHaveBeenCalledWith(
      "pricing_view",
      { from: "direct" },
      { ip: "203.0.113.9", userAgent: CHROME_MAC, host: "trackrjobs.ca" },
    );
  });
});
