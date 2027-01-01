import type Stripe from "stripe";

/**
 * Whether a subscription is set to end on or before `at` (Unix seconds), so it neither renews nor
 * charges then. Classic billing mode marks a cancel with cancel_at_period_end, but in flexible
 * billing mode the customer portal sets only cancel_at (to the period end) and leaves
 * cancel_at_period_end false. A cancel_at after `at` still renews or charges at `at` first.
 */
export function endsBy(
  sub: Pick<Stripe.Subscription, "cancel_at" | "cancel_at_period_end">,
  at: number | null | undefined,
): boolean {
  if (sub.cancel_at_period_end) return true;
  return sub.cancel_at != null && at != null && sub.cancel_at <= at;
}
