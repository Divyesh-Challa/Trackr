import * as Sentry from "@sentry/nextjs";
import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { emailConfigured, sendEmail } from "@/lib/email";
import { SITE_URL } from "@/lib/site";
import { getStripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { billingEventsFor } from "@/lib/billing-events";
import { captureServerEvent } from "@/lib/analytics-server";
import { endsBy } from "@/lib/subscription-end";
import { planPriceLabel, renderTrialEndingEmail } from "@/lib/trial-reminder";

export const runtime = "nodejs";

type StripeClient = NonNullable<ReturnType<typeof getStripe>>;
type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;

async function resolveCustomerEmail(stripe: StripeClient, customerId: string): Promise<string | null> {
  const customer = await stripe.customers.retrieve(customerId);
  if ("deleted" in customer && customer.deleted) return null;
  return customer.email ?? null;
}

// Stripe's built-in 7-day reminder fires on day 0 of a 7-day trial, so we email on trial_will_end (3 days before charge).
async function sendTrialEndingReminder(stripe: StripeClient, admin: AdminClient, sub: Stripe.Subscription) {
  if (!sub.trial_end || endsBy(sub, sub.trial_end)) return;
  if (!emailConfigured()) throw new Error("email not configured");

  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const email = await resolveCustomerEmail(stripe, customerId);
  if (!email) {
    console.warn(`trial_will_end email skipped: no email for customer ${customerId}`);
    return;
  }

  let timeZone: string | null = null;
  if (sub.metadata?.user_id) {
    const { data } = await admin.from("profiles").select("timezone").eq("id", sub.metadata.user_id).maybeSingle();
    timeZone = data?.timezone ?? null;
  }

  const price = sub.items.data[0]?.price;
  const planLabel = planPriceLabel(
    price?.unit_amount,
    price?.currency,
    price?.recurring?.interval,
    price?.recurring?.interval_count,
  );
  const { subject, text } = renderTrialEndingEmail({
    trialEnd: sub.trial_end,
    timeZone,
    planLabel,
    pricingUrl: `${SITE_URL}/pricing`,
  });

  await sendEmail({ to: email, subject, text });
}

// The only writer of public.subscriptions. Every event is signature-verified.
export async function POST(request: NextRequest) {
  const stripe = getStripe();
  const admin = createAdminClient();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !admin || !secret) return NextResponse.json({ error: "billing not configured" }, { status: 503 });

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(await request.text(), request.headers.get("stripe-signature") ?? "", secret);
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
      // The column means "ends at current_period_end instead of renewing", which /pricing and the
      // board's trial notice read; a flexible-mode portal cancel says so only through cancel_at.
      cancel_at_period_end: endsBy(sub, item?.current_period_end),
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
      // The request is Stripe's, so there is no visitor to count it under. The subscription id stays in Postgres:
      // it would link one person's events across days, which cookieless analytics rules out.
      await captureServerEvent(name, {}, null);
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
