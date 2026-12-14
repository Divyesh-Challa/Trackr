import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import type { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const { mockSentryCapture, mockGetStripe, mockCreateAdminClient } = vi.hoisted(() => ({
  mockSentryCapture: vi.fn(),
  mockGetStripe: vi.fn(),
  mockCreateAdminClient: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({ captureException: mockSentryCapture }));
vi.mock("@/lib/stripe", () => ({ getStripe: mockGetStripe }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));

import { POST } from "../route";

const WEBHOOK_SECRET = "whsec_test_secret_for_trial_will_end";
const realStripe = new Stripe("sk_test_dummy");

function makeSignedRequest(event: Record<string, unknown>, signature?: string): NextRequest {
  const payload = JSON.stringify(event);
  const sig = signature ?? realStripe.webhooks.generateTestHeaderString({
    payload,
    secret: WEBHOOK_SECRET,
  });
  return new Request("http://localhost:3000/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": sig, "content-type": "application/json" },
    body: payload,
  }) as unknown as NextRequest;
}

function makeTrialWillEndEvent(overrides?: Partial<Record<string, unknown>>) {
  return {
    id: "evt_trial_1",
    object: "event",
    type: "customer.subscription.trial_will_end",
    data: {
      object: {
        id: "sub_trial_123",
        object: "subscription",
        customer: "cus_123",
        status: "trialing",
        cancel_at_period_end: false,
        trial_end: Date.UTC(2026, 11, 17, 15, 0, 0) / 1000,
        metadata: { user_id: "user_1" },
        items: {
          data: [{
            price: {
              lookup_key: "trackr_pro_term",
              unit_amount: 2900,
              currency: "cad",
              recurring: { interval: "month", interval_count: 4 },
            },
          }],
        },
        ...overrides,
      },
    },
  };
}

// Intent: TRL-8 part align-billing-and-trial-email (handle customer.subscription.trial_will_end via Resend).
describe("POST /api/stripe/webhook trial_will_end", () => {
  const origEnv = { ...process.env };
  let fetchMock: ReturnType<typeof vi.fn>;
  let monitorInsert: ReturnType<typeof vi.fn>;
  let portalCreate: ReturnType<typeof vi.fn>;
  let customerRetrieve: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.DIGEST_FROM = "Trackr <digest@trackr.example>";

    portalCreate = vi.fn().mockResolvedValue({ url: "https://billing.stripe.com/p/session/live_portal" });
    customerRetrieve = vi.fn().mockResolvedValue({ id: "cus_123", email: "student@uwaterloo.ca" });
    monitorInsert = vi.fn().mockResolvedValue({ error: null });

    mockGetStripe.mockReturnValue({
      webhooks: realStripe.webhooks,
      customers: { retrieve: customerRetrieve },
      billingPortal: { sessions: { create: portalCreate } },
    });
    mockCreateAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "monitor_errors") return { insert: monitorInsert };
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: { user_id: "user_1" } }),
            }),
          }),
        };
      }),
      auth: { admin: { getUserById: vi.fn().mockResolvedValue({ data: { user: { email: "fallback@uwaterloo.ca" } } }) } },
    });

    fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "email_1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.unstubAllGlobals();
  });

  it("sends a plain reminder email with billing portal link via Resend", async () => {
    const res = await POST(makeSignedRequest(makeTrialWillEndEvent()));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });

    expect(portalCreate).toHaveBeenCalledWith({
      customer: "cus_123",
      return_url: "http://localhost:3000/pricing",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Authorization: "Bearer re_test_key",
      "Content-Type": "application/json",
      "Idempotency-Key": `trial-will-end-sub_trial_123-${Date.UTC(2026, 11, 17, 15, 0, 0) / 1000}`,
    });
    const body = JSON.parse(init.body as string);
    expect(body.from).toBe("Trackr <digest@trackr.example>");
    expect(body.to).toEqual(["student@uwaterloo.ca"]);
    expect(body.subject).toBe("Your Trackr Pro trial ends on December 17, 2026");
    expect(body.text).toContain("$29 CAD / 4 months");
    expect(body.text).toContain("https://billing.stripe.com/p/session/live_portal");
    expect(body.text).toContain("http://localhost:3000/pricing");
  });

  it("falls back to /pricing when billing portal session creation fails", async () => {
    portalCreate.mockRejectedValueOnce(new Error("portal not configured"));
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const res = await POST(makeSignedRequest(makeTrialWillEndEvent()));
    warnSpy.mockRestore();

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.text).toContain("http://localhost:3000/pricing");
  });

  it("skips sending email when the subscription is already set to cancel at period end", async () => {
    const res = await POST(makeSignedRequest(makeTrialWillEndEvent({ cancel_at_period_end: true })));
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(portalCreate).not.toHaveBeenCalled();
  });

  it("skips sending without returning 500 when RESEND_API_KEY or DIGEST_FROM is unset", async () => {
    delete process.env.RESEND_API_KEY;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const res = await POST(makeSignedRequest(makeTrialWillEndEvent()));
    warnSpy.mockRestore();

    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(monitorInsert).not.toHaveBeenCalled();
  });

  it("rejects an invalid Stripe signature with 400 and sends no email", async () => {
    const res = await POST(makeSignedRequest(makeTrialWillEndEvent(), "t=123,v1=bad"));
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("records monitor_errors and returns 500 when Resend fails so Stripe retries", async () => {
    fetchMock.mockResolvedValueOnce(new Response("rate limited", { status: 502 }));

    const res = await POST(makeSignedRequest(makeTrialWillEndEvent()));
    expect(res.status).toBe(500);
    expect(mockSentryCapture).toHaveBeenCalledTimes(1);
    expect(monitorInsert).toHaveBeenCalledWith({
      source: "stripe_webhook",
      message: expect.stringContaining("customer.subscription.trial_will_end: Resend 502"),
    });
  });
});
