import type Stripe from "stripe";

export type BillingEventName = "trial_started" | "trial_converted" | "subscription_canceled";

/**
 * The funnel events a Stripe subscription event represents. `previous_attributes.status` is only present
 * on updates, and a trial that was never converted never reaches `active`, so it is the only way to tell a
 * conversion from any other move to active.
 */
export function billingEventsFor(event: Pick<Stripe.Event, "type" | "data">): BillingEventName[] {
  if (!event.type.startsWith("customer.subscription.")) return [];
  const sub = event.data.object as Stripe.Subscription;
  const previous = (event.data as { previous_attributes?: { status?: string } }).previous_attributes?.status;
  const out: BillingEventName[] = [];
  if (event.type === "customer.subscription.created" && sub.status === "trialing") out.push("trial_started");
  if (event.type === "customer.subscription.updated") {
    if (previous === "trialing" && sub.status === "active") out.push("trial_converted");
    if (sub.status === "canceled" && previous !== undefined && previous !== "canceled") out.push("subscription_canceled");
  }
  if (event.type === "customer.subscription.deleted") out.push("subscription_canceled");
  return out;
}
