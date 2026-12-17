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
vi.mock("@/lib/stripe", () => ({ getStripe: mockGetStripe, TRIAL_DAYS: 7 }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));

import { POST } from "../route";

const WEBHOOK_SECRET = "whsec_test_secret_for_trial_will_end";
const realStripe = new Stripe("sk_test_dummy");
// 2026-12-18 02:30 UTC is Dec 17 8:30 PM CST in America/Regina.
const TRIAL_END_UNIX = Date.UTC(2026, 11, 18, 2, 30, 0) / 1000;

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
        trial_end: TRIAL_END_UNIX,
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

describe("POST /api/stripe/webhook trial_will_end", () => {
  const origEnv = { ...process.env };
  let fetchMock: ReturnType<typeof vi.fn>;
  let monitorInsert: ReturnType<typeof vi.fn>;
  let customerRetrieve: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.DIGEST_FROM = "Trackr <digest@trackr.example>";

    customerRetrieve = vi.fn().mockResolvedValue({ id: "cus_123", email: "student@uwaterloo.ca" });
    monitorInsert = vi.fn().mockResolvedValue({ error: null });

    mockGetStripe.mockReturnValue({
      webhooks: realStripe.webhooks,
      customers: { retrieve: customerRetrieve },
    });
    mockCreateAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "monitor_errors") return { insert: monitorInsert };
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { timezone: "America/Regina" } }),
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: { user_id: "user_1" } }),
            }),
          }),
        };
      }),
    });

    fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "email_1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.unstubAllGlobals();
  });

  it("sends a plain reminder email with user-timezone date and /pricing link via Resend", async () => {
    const res = await POST(makeSignedRequest(makeTrialWillEndEvent()));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });

    expect(customerRetrieve).toHaveBeenCalledWith("cus_123");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Authorization: "Bearer re_test_key",
      "Content-Type": "application/json",
      "Idempotency-Key": `trial-will-end-sub_trial_123-${TRIAL_END_UNIX}`,
    });
    const body = JSON.parse(init.body as string);
    expect(body.from).toBe("Trackr <digest@trackr.example>");
    expect(body.to).toEqual(["student@uwaterloo.ca"]);
    expect(body.subject).toBe("Your Trackr Pro trial ends on December 17, 2026");
    expect(body.text).toMatch(/December 17, 2026.+8:30 PM CST/);
    expect(body.text).toContain("$29 CAD / 4 months");
    expect(body.text).toContain("http://localhost:3000/pricing");
  });

  it("labels the $80 CAD year plan from the Stripe price in the trial-ending email", async () => {
    const res = await POST(makeSignedRequest(makeTrialWillEndEvent({
      items: {
        data: [{
          price: {
            lookup_key: "trackr_pro_year",
            unit_amount: 8000,
            currency: "cad",
            recurring: { interval: "year", interval_count: 1 },
          },
        }],
      },
    })));

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.text).toContain("$80 CAD / year");
  });

  it("skips sending email when the subscription is already set to cancel at period end", async () => {
    const res = await POST(makeSignedRequest(makeTrialWillEndEvent({ cancel_at_period_end: true })));
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(customerRetrieve).not.toHaveBeenCalled();
  });

  it("returns 500 and records monitor_errors when RESEND_API_KEY or DIGEST_FROM is unset", async () => {
    delete process.env.RESEND_API_KEY;

    const res = await POST(makeSignedRequest(makeTrialWillEndEvent()));
    expect(res.status).toBe(500);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockSentryCapture).toHaveBeenCalledTimes(1);
    expect(monitorInsert).toHaveBeenCalledWith({
      source: "stripe_webhook",
      message: "customer.subscription.trial_will_end: email not configured",
    });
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
