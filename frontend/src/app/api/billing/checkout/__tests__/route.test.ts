import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const { mockGetStripe, mockCreateClient, mockCreateAdminClient, mockCaptureServerEvent } = vi.hoisted(() => ({
  mockGetStripe: vi.fn(),
  mockCreateClient: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockCaptureServerEvent: vi.fn(),
}));

vi.mock("@/lib/stripe", async () => {
  const actual = await vi.importActual<typeof import("@/lib/stripe")>("@/lib/stripe");
  return { ...actual, getStripe: mockGetStripe };
});
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));
vi.mock("@/lib/analytics-server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/analytics-server")>("@/lib/analytics-server");
  return { ...actual, captureServerEvent: mockCaptureServerEvent };
});

import { POST } from "../route";

const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

function makeCheckoutRequest(plan?: string, headers?: Record<string, string>): NextRequest {
  const form = new FormData();
  if (plan !== undefined) form.set("plan", plan);
  const req = new Request("https://trackr.example/api/billing/checkout", {
    method: "POST",
    body: form,
    headers,
  });
  return Object.assign(req, { nextUrl: new URL("https://trackr.example/api/billing/checkout") }) as unknown as NextRequest;
}

describe("POST /api/billing/checkout plan validation", () => {
  let pricesList: ReturnType<typeof vi.fn>;
  let sessionsCreate: ReturnType<typeof vi.fn>;
  let customersCreate: ReturnType<typeof vi.fn>;
  let eventsInsert: ReturnType<typeof vi.fn>;
  let subsUpsert: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    pricesList = vi.fn().mockImplementation(({ lookup_keys }: { lookup_keys: string[] }) =>
      Promise.resolve({ data: [{ id: `price_for_${lookup_keys[0]}` }] }),
    );
    sessionsCreate = vi.fn().mockResolvedValue({ url: "https://checkout.stripe.com/c/pay/cs_test_123" });
    customersCreate = vi.fn().mockResolvedValue({ id: "cus_new" });
    eventsInsert = vi.fn().mockResolvedValue({ error: null });
    subsUpsert = vi.fn().mockResolvedValue({ error: null });

    mockGetStripe.mockReturnValue({
      prices: { list: pricesList },
      customers: { create: customersCreate },
      checkout: { sessions: { create: sessionsCreate } },
    });
    mockCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "user_1", email: "student@uwaterloo.ca" } },
        }),
      },
    });
    mockCreateAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "events") return { insert: eventsInsert };
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null }),
            }),
          }),
          upsert: subsUpsert,
        };
      }),
    });
  });

  it("accepts plan=year, looks up trackr_pro_year, logs checkout_start, and creates a trial checkout session", async () => {
    const res = await POST(makeCheckoutRequest("year"));

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://checkout.stripe.com/c/pay/cs_test_123");
    expect(eventsInsert).toHaveBeenCalledWith({
      user_id: "user_1",
      name: "checkout_start",
      props: { plan: "year" },
    });
    expect(pricesList).toHaveBeenCalledWith({
      lookup_keys: ["trackr_pro_year"],
      active: true,
      limit: 1,
    });
    expect(sessionsCreate).toHaveBeenCalledWith(expect.objectContaining({
      line_items: [{ price: "price_for_trackr_pro_year", quantity: 1 }],
      subscription_data: { metadata: { user_id: "user_1" }, trial_period_days: 7 },
    }));
  });

  // Intent (server events to PostHog): checkout_start reaches PostHog cookieless like the browser's events, with no user id.
  it("sends checkout_start to PostHog with the plan and the visitor's request, and no user id", async () => {
    await POST(makeCheckoutRequest("year", { "cf-connecting-ip": "203.0.113.9", "user-agent": CHROME_MAC, host: "trackrjobs.ca" }));

    expect(mockCaptureServerEvent).toHaveBeenCalledTimes(1);
    expect(mockCaptureServerEvent).toHaveBeenCalledWith(
      "checkout_start",
      { plan: "year" },
      { ip: "203.0.113.9", userAgent: CHROME_MAC, host: "trackrjobs.ca" },
    );
  });

  it("accepts plan=term and looks up trackr_pro_term", async () => {
    const res = await POST(makeCheckoutRequest("term"));

    expect(res.status).toBe(303);
    expect(eventsInsert).toHaveBeenCalledWith({
      user_id: "user_1",
      name: "checkout_start",
      props: { plan: "term" },
    });
    expect(pricesList).toHaveBeenCalledWith({
      lookup_keys: ["trackr_pro_term"],
      active: true,
      limit: 1,
    });
  });

  it("falls back to monthly for missing, unknown, or prototype-property plan values", async () => {
    for (const raw of [undefined, "yearly", "toString"]) {
      vi.clearAllMocks();
      const res = await POST(makeCheckoutRequest(raw));
      expect(res.status).toBe(303);
      expect(eventsInsert).toHaveBeenCalledWith({
        user_id: "user_1",
        name: "checkout_start",
        props: { plan: "monthly" },
      });
      expect(pricesList).toHaveBeenCalledWith({
        lookup_keys: ["trackr_pro_monthly"],
        active: true,
        limit: 1,
      });
    }
  });
});
