import "server-only";
import Stripe from "stripe";

// Prices are found by lookup key, so no price IDs need to live in env vars.
export const PLANS = {
  monthly: { lookupKey: "trackr_pro_monthly", label: "$7.99 CAD / month" },
  term: { lookupKey: "trackr_pro_term", label: "$29 CAD / 4 months" },
  year: { lookupKey: "trackr_pro_year", label: "$80 CAD / year" },
} as const;
/** Days of free Pro before the first charge; once per account (a card is collected up front). */
export const TRIAL_DAYS = 7;
export type Plan = keyof typeof PLANS;

export function parsePlan(value: unknown): Plan {
  return typeof value === "string" && Object.hasOwn(PLANS, value) ? (value as Plan) : "monthly";
}

let client: Stripe | null | undefined;

/** The Stripe client, or null while billing isn't configured (no secret key). */
export function getStripe(): Stripe | null {
  if (client === undefined) {
    const key = process.env.STRIPE_SECRET_KEY;
    client = key ? new Stripe(key) : null;
  }
  return client;
}

export function billingConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY);
}
