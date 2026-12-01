"use server";

import { createClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";

const ENDED = new Set(["none", "canceled", "incomplete_expired"]);

/** Cancels any live Stripe subscription first, so a deleted account is never billed again. */
export async function deleteAccount(): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: "Sign in first." };

  const { data: sub } = await supabase.from("subscriptions").select("stripe_subscription_id, status").maybeSingle();
  if (sub?.stripe_subscription_id && !ENDED.has(sub.status)) {
    const stripe = getStripe();
    if (!stripe) return { ok: false, error: "Billing is unavailable right now, so we can't cancel your subscription. Try again later." };
    try {
      await stripe.subscriptions.cancel(sub.stripe_subscription_id);
    } catch (err) {
      // Already gone on Stripe's side is fine; anything else stops the delete so billing can't outlive the account.
      if ((err as { code?: string }).code !== "resource_missing") {
        console.error("subscription cancel failed", err);
        return { ok: false, error: "Couldn't cancel your Pro subscription, so your account wasn't deleted. Try again, or cancel from Pricing first." };
      }
    }
  }

  const { error } = await supabase.rpc("delete_my_account");
  if (error) return { ok: false, error: `Couldn't delete your account: ${error.message}` };
  await supabase.auth.signOut();
  return { ok: true };
}
