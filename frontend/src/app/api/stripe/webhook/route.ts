import * as Sentry from "@sentry/nextjs";
import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { SITE_URL } from "@/lib/site";
import { getStripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { billingEventsFor } from "@/lib/billing-events";
import { planPriceLabel, renderTrialEndingEmail } from "@/lib/trial-reminder";

export const runtime = "nodejs";

type StripeClient = NonNullable<ReturnType<typeof getStripe>>;
type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;

async function resolveCustomerEmail(stripe: StripeClient, admin: AdminClient, sub: Stripe.Subscription): Promise<string | null> {
  if (typeof sub.customer !== "string" && !("deleted" in sub.customer && sub.customer.deleted) && sub.customer.email) {
    return sub.customer.email;
  }
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const customer = await stripe.customers.retrieve(customerId);
  if (!("deleted" in customer && customer.deleted) && customer.email) return customer.email;

  let userId = sub.metadata?.user_id || null;
  if (!userId) {
    const { data } = await admin.from("subscriptions").select("user_id").eq("stripe_customer_id", customerId).maybeSingle();
    userId = data?.user_id ?? null;
  }
  if (!userId) return null;
  const { data } = await admin.auth.admin.getUserById(userId);
  return data.user?.email ?? null;
}

// Stripe's built-in 7-day reminder fires on day 0 of a 7-day trial, so we email on trial_will_end (3 days before charge).
async function sendTrialEndingReminder(stripe: StripeClient, admin: AdminClient, sub: Stripe.Subscription) {
  if (sub.cancel_at_period_end) return;
  const { RESEND_API_KEY, DIGEST_FROM } = process.env;
  if (!RESEND_API_KEY || !DIGEST_FROM) {
    console.warn("trial_will_end email skipped: RESEND_API_KEY or DIGEST_FROM not configured");
    return;
  }

  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const email = await resolveCustomerEmail(stripe, admin, sub);
  if (!email) {
    console.warn(`trial_will_end email skipped: no email for customer ${customerId}`);
    return;
  }

  const pricingUrl = `${SITE_URL}/pricing`;
  let manageUrl = pricingUrl;
  try {
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: pricingUrl,
    });
    manageUrl = portal.url;
  } catch (err) {
    console.warn("trial_will_end portal session failed; falling back to /pricing", err);
  }

  const price = sub.items.data[0]?.price;
  const planLabel = planPriceLabel(
    price?.lookup_key,
    price?.unit_amount,
    price?.currency,
    price?.recurring?.interval,
    price?.recurring?.interval_count,
  );
  const { subject, text } = renderTrialEndingEmail({
    trialEnd: sub.trial_end,
    planLabel,
    manageUrl,
    pricingUrl,
  });

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `trial-will-end-${sub.id}-${sub.trial_end ?? "none"}`,
    },
    body: JSON.stringify({
      from: DIGEST_FROM,
      to: [email],
      subject,
      text,
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}

// The only writer of public.subscriptions. Every event is signature-verified.
export async function POST(request: NextRequest) {
  const stripe = getStripe();
  const admin = createAdminClient();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !admin || !secret) return NextResponse.json({ error: "billing not configured" }, { status: 503 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  const save = async (sub: Stripe.Subscription, fallbackUserId?: string | null) => {
    const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
    let userId = sub.metadata?.user_id || fallbackUserId || null;
    if (!userId) {
      const { data } = await admin.from("subscriptions").select("user_id").eq("stripe_customer_id", customerId).maybeSingle();
      userId = data?.user_id ?? null;
    }
    if (!userId) throw new Error(`no user for customer ${customerId}`);
    const item = sub.items.data[0];
    const { error } = await admin.from("subscriptions").upsert({
      user_id: userId,
      stripe_customer_id: customerId,
      stripe_subscription_id: sub.id,
      status: sub.status,
      price_lookup_key: item?.price.lookup_key ?? null,
      current_period_end: item?.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null,
      cancel_at_period_end: sub.cancel_at_period_end,
    });
    if (error) throw new Error(error.message);
    return userId;
  };

  // Stripe retries failed deliveries, so each billing event is written once per subscription.
  const record = async (sub: Stripe.Subscription, userId: string) => {
    for (const name of billingEventsFor(event)) {
      const { count } = await admin
        .from("events")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("name", name)
        .contains("props", { subscription_id: sub.id });
      if (count) continue;
      const { error } = await admin.from("events").insert({ user_id: userId, name, props: { subscription_id: sub.id } });
      if (error) throw new Error(error.message);
    }
  };

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        if (session.mode === "subscription" && session.subscription) {
          const subId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
          await save(await stripe.subscriptions.retrieve(subId), session.client_reference_id);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await record(event.data.object, await save(event.data.object));
        break;
      case "customer.subscription.trial_will_end":
        await sendTrialEndingReminder(stripe, admin, event.data.object);
        break;
    }
  } catch (err) {
    // The `stripe_webhook_errors` monitor pages on these. A 500 makes Stripe retry the event later.
    const message = (err as Error).message;
    Sentry.captureException(err);
    await admin.from("monitor_errors").insert({ source: "stripe_webhook", message: `${event.type}: ${message}`.slice(0, 500) });
    return NextResponse.json({ error: message }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
