import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;

vi.mock("server-only", () => ({}));

const { mockCreateClient, mockGetSubscription, mockProfileTimezone } = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockGetSubscription: vi.fn(),
  mockProfileTimezone: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("@/lib/data/billing", () => ({
  getSubscription: mockGetSubscription,
  logPricingView: vi.fn().mockResolvedValue({ error: null }),
}));
vi.mock("@/lib/data/profiles", () => ({ profileTimezone: mockProfileTimezone }));

import PricingPage from "../page";

describe("/pricing", () => {
  it("says a cancelled trial ends on its date instead of naming a first charge", async () => {
    mockCreateClient.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user_1" } } }) } });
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
});
