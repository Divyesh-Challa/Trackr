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
vi.mock("@/lib/data/billing", () => ({ getSubscription: mockGetSubscription }));
vi.mock("@/lib/data/profiles", () => ({ profileTimezone: mockProfileTimezone }));

import TrialNotice from "../TrialNotice";

describe("TrialNotice", () => {
  it("labels a trialing year-plan subscription as $80 CAD / year from PLANS", async () => {
    mockCreateClient.mockResolvedValue({});
    mockGetSubscription.mockResolvedValue({
      data: {
        status: "trialing",
        cancel_at_period_end: false,
        price_lookup_key: "trackr_pro_year",
        current_period_end: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      },
    });
    mockProfileTimezone.mockResolvedValue({ data: { timezone: "America/Toronto" } });

    const element = await TrialNotice();
    expect(element).not.toBeNull();
    const html = renderToStaticMarkup(element);
    expect(html).toContain("$80 CAD / year");
  });

  it("warns of no charge once the trial is set to end, even inside the notice window", async () => {
    mockCreateClient.mockResolvedValue({});
    mockGetSubscription.mockResolvedValue({
      data: {
        status: "trialing",
        cancel_at_period_end: true,
        price_lookup_key: "trackr_pro_term",
        current_period_end: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      },
    });
    mockProfileTimezone.mockResolvedValue({ data: { timezone: "America/Toronto" } });

    expect(await TrialNotice()).toBeNull();
  });
});
