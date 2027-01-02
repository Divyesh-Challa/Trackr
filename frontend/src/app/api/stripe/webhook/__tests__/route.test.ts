import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import type { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const { mockSentryCapture, mockGetStripe, mockCreateAdminClient, mockEmailSend, mockCaptureServerEvent } = vi.hoisted(() => ({
  mockEmailSend: vi.fn(),
  mockSentryCapture: vi.fn(),
  mockGetStripe: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockCaptureServerEvent: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({ captureException: mockSentryCapture }));
vi.mock("@/lib/stripe", () => ({ getStripe: mockGetStripe, TRIAL_DAYS: 7 }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: { EMAIL: { send: mockEmailSend } } }) }));
vi.mock("@/lib/analytics-server", () => ({ captureServerEvent: mockCaptureServerEvent }));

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

// A trial cancelled in the customer portal under flexible billing mode, with the fields Stripe's
// sandbox set on such a cancel: cancel_at is the trial end and cancel_at_period_end stays false.
function makePortalCancelEvent() {
  return {
    id: "evt_portal_cancel_1",
    object: "event",
    type: "customer.subscription.updated",
    data: {
      object: {
        id: "sub_trial_123",
        object: "subscription",
        billing_mode: { type: "flexible" },
        customer: "cus_123",
        status: "trialing",
        cancel_at: TRIAL_END_UNIX,
        cancel_at_period_end: false,
        canceled_at: TRIAL_END_UNIX - 4 * 86_400,
        trial_end: TRIAL_END_UNIX,
        metadata: { user_id: "user_1" },
        items: {
          data: [{
            current_period_end: TRIAL_END_UNIX,
            price: { lookup_key: "trackr_pro_term", unit_amount: 2900, currency: "cad", recurring: { interval: "month", interval_count: 4 } },
          }],
        },
      },
      previous_attributes: { cancel_at: null, canceled_at: null },
    },
  };
}

// A trial started from Checkout, as Stripe sends it when the subscription is created.
function makeTrialCreatedEvent() {
  return {
    id: "evt_trial_created_1",
    object: "event",
    type: "customer.subscription.created",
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
            current_period_end: TRIAL_END_UNIX,
            price: { lookup_key: "trackr_pro_term", unit_amount: 2900, currency: "cad", recurring: { interval: "month", interval_count: 4 } },
          }],
        },
      },
    },
  };
}

describe("POST /api/stripe/webhook", () => {
  const origEnv = { ...process.env };
  let monitorInsert: ReturnType<typeof vi.fn>;
  let customerRetrieve: ReturnType<typeof vi.fn>;
  let subscriptionsUpsert: ReturnType<typeof vi.fn>;
  let eventsInsert: ReturnType<typeof vi.fn>;
  let recordedEvents: number;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.EMAIL_FROM = "Trackr <hello@trackr.example>";

    customerRetrieve = vi.fn().mockResolvedValue({ id: "cus_123", email: "student@uwaterloo.ca" });
    monitorInsert = vi.fn().mockResolvedValue({ error: null });
    subscriptionsUpsert = vi.fn().mockResolvedValue({ error: null });
    eventsInsert = vi.fn().mockResolvedValue({ error: null });
    recordedEvents = 0;

    mockGetStripe.mockReturnValue({
      webhooks: realStripe.webhooks,
      customers: { retrieve: customerRetrieve },
    });
    mockCreateAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "monitor_errors") return { insert: monitorInsert };
        if (table === "events") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({ contains: vi.fn(async () => ({ count: recordedEvents })) }),
              }),
            }),
            insert: eventsInsert,
          };
        }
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
          upsert: subscriptionsUpsert,
        };
      }),
    });

    mockEmailSend.mockResolvedValue({ messageId: "msg_1" });
  });

  afterEach(() => {
    process.env = { ...origEnv };
  });

  it("sends a plain reminder email with user-timezone date and /pricing link through the EMAIL binding", async () => {
    const res = await POST(makeSignedRequest(makeTrialWillEndEvent()));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });

    expect(customerRetrieve).toHaveBeenCalledWith("cus_123");
    expect(mockEmailSend).toHaveBeenCalledTimes(1);
    const body = mockEmailSend.mock.calls[0][0];
    expect(body.from).toBe("Trackr <hello@trackr.example>");
    expect(body.to).toBe("student@uwaterloo.ca");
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
    expect(mockEmailSend).toHaveBeenCalledTimes(1);
    expect(mockEmailSend.mock.calls[0][0].text).toContain("$80 CAD / year");
  });

  it("skips sending email when the subscription is already set to cancel at period end", async () => {
    const res = await POST(makeSignedRequest(makeTrialWillEndEvent({ cancel_at_period_end: true })));
    expect(res.status).toBe(200);
    expect(mockEmailSend).not.toHaveBeenCalled();
    expect(customerRetrieve).not.toHaveBeenCalled();
  });

  it("skips the reminder for a trial cancelled in the portal, which sets only cancel_at under flexible billing", async () => {
    const res = await POST(makeSignedRequest(makeTrialWillEndEvent({ cancel_at: TRIAL_END_UNIX, billing_mode: { type: "flexible" } })));
    expect(res.status).toBe(200);
    expect(mockEmailSend).not.toHaveBeenCalled();
    expect(customerRetrieve).not.toHaveBeenCalled();
  });

  it("still sends the reminder when the subscription ends later than the trial, since the trial end charges first", async () => {
    const res = await POST(makeSignedRequest(makeTrialWillEndEvent({ cancel_at: TRIAL_END_UNIX + 30 * 86_400 })));
    expect(res.status).toBe(200);
    expect(mockEmailSend).toHaveBeenCalledTimes(1);
    expect(mockEmailSend.mock.calls[0][0].subject).toBe("Your Trackr Pro trial ends on December 17, 2026");
  });

  it("saves a trial cancelled in the portal under flexible billing as ending at its period end", async () => {
    const res = await POST(makeSignedRequest(makePortalCancelEvent()));
    expect(res.status).toBe(200);
    expect(subscriptionsUpsert).toHaveBeenCalledWith({
      user_id: "user_1",
      stripe_customer_id: "cus_123",
      stripe_subscription_id: "sub_trial_123",
      status: "trialing",
      price_lookup_key: "trackr_pro_term",
      current_period_end: "2026-12-18T02:30:00.000Z",
      cancel_at_period_end: true,
    });
  });

  // Intent (server events to PostHog): the webhook's trial events reach PostHog like the browser's events, with no user id.
  it("sends trial_started to PostHog with no subscription id or visitor when it first records the trial", async () => {
    const res = await POST(makeSignedRequest(makeTrialCreatedEvent()));

    expect(res.status).toBe(200);
    expect(eventsInsert).toHaveBeenCalledWith({ user_id: "user_1", name: "trial_started", props: { subscription_id: "sub_trial_123" } });
    expect(mockCaptureServerEvent).toHaveBeenCalledTimes(1);
    expect(mockCaptureServerEvent).toHaveBeenCalledWith("trial_started", {}, null);
  });

  it("sends nothing to PostHog again when Stripe redelivers a trial it already recorded", async () => {
    recordedEvents = 1;

    const res = await POST(makeSignedRequest(makeTrialCreatedEvent()));

    expect(res.status).toBe(200);
    expect(eventsInsert).not.toHaveBeenCalled();
    expect(mockCaptureServerEvent).not.toHaveBeenCalled();
  });

  it("returns 500 and records monitor_errors when EMAIL_FROM is unset", async () => {
    delete process.env.EMAIL_FROM;

    const res = await POST(makeSignedRequest(makeTrialWillEndEvent()));
    expect(res.status).toBe(500);
    expect(mockEmailSend).not.toHaveBeenCalled();
    expect(mockSentryCapture).toHaveBeenCalledTimes(1);
    expect(monitorInsert).toHaveBeenCalledWith({
      source: "stripe_webhook",
      message: "customer.subscription.trial_will_end: email not configured",
    });
  });

  it("rejects an invalid Stripe signature with 400 and sends no email", async () => {
    const res = await POST(makeSignedRequest(makeTrialWillEndEvent(), "t=123,v1=bad"));
    expect(res.status).toBe(400);
    expect(mockEmailSend).not.toHaveBeenCalled();
  });

  it("records monitor_errors and returns 500 when Cloudflare refuses the send so Stripe retries", async () => {
    mockEmailSend.mockRejectedValueOnce(new Error("E_RATE_LIMIT_EXCEEDED: daily sending limit reached"));

    const res = await POST(makeSignedRequest(makeTrialWillEndEvent()));
    expect(res.status).toBe(500);
    expect(mockSentryCapture).toHaveBeenCalledTimes(1);
    expect(monitorInsert).toHaveBeenCalledWith({
      source: "stripe_webhook",
      message: expect.stringContaining("customer.subscription.trial_will_end: E_RATE_LIMIT_EXCEEDED"),
    });
  });
});
