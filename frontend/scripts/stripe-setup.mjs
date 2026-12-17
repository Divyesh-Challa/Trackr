// One-time Stripe setup (test or live, depending on the key in frontend/.env.local):
//   node scripts/stripe-setup.mjs [https://your-site.example]
// Creates the "Trackr Pro" product with monthly, 4-month-term and yearly CAD prices (found later by lookup
// key; a changed amount gets a new price that takes over the key), a customer-portal configuration, and the webhook endpoint. Writes
// STRIPE_WEBHOOK_SECRET into frontend/.env.local without printing it. Safe to re-run.
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Stripe from "stripe";

export const PRICES = [
  { lookup_key: "trackr_pro_monthly", unit_amount: 799, recurring: { interval: "month", interval_count: 1 }, nickname: "Pro monthly" },
  { lookup_key: "trackr_pro_term", unit_amount: 2900, recurring: { interval: "month", interval_count: 4 }, nickname: "Pro 4-month term" },
  { lookup_key: "trackr_pro_year", unit_amount: 8000, recurring: { interval: "year", interval_count: 1 }, nickname: "Pro year" },
];
export const RETIRED = ["trackr_pro_yearly"];
export const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.trial_will_end",
];

/** @param {{ stripe: Stripe; site: string; writeWebhookSecret?: (secret: string) => void; log?: (msg: string) => void }} opts */
export async function setupStripe({ stripe, site, writeWebhookSecret, log = console.log }) {
  const normalizedSite = site.replace(/\/$/, "");
  const existing = await stripe.prices.list({ lookup_keys: [...PRICES.map((p) => p.lookup_key), ...RETIRED], limit: 10 });
  let productId = existing.data[0]?.product;
  if (!productId) {
    const product = await stripe.products.create({ name: "Trackr Pro", description: "Unlimited applications and AI tools for your internship search." });
    productId = product.id;
  }
  for (const p of PRICES) {
    const current = existing.data.find((e) => e.lookup_key === p.lookup_key);
    const same = current && current.unit_amount === p.unit_amount && current.recurring?.interval === p.recurring.interval
      && current.recurring?.interval_count === p.recurring.interval_count;
    if (same) continue;
    await stripe.prices.create({
      ...p, product: typeof productId === "string" ? productId : productId.id, currency: "cad", transfer_lookup_key: true,
    });
    // The old price keeps billing anyone already on it; it just can't be picked for new checkouts.
    if (current) await stripe.prices.update(current.id, { active: false });
    log(`Created price ${p.lookup_key}`);
  }
  for (const old of existing.data.filter((e) => RETIRED.includes(e.lookup_key) && e.active)) {
    await stripe.prices.update(old.id, { active: false });
    log(`Archived price ${old.lookup_key}`);
  }

  const configs = await stripe.billingPortal.configurations.list({ limit: 1, is_default: true });
  if (!configs.data.length) {
    await stripe.billingPortal.configurations.create({
      business_profile: { privacy_policy_url: `${normalizedSite}/privacy`, terms_of_service_url: `${normalizedSite}/terms` },
      features: {
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        subscription_cancel: { enabled: true, mode: "at_period_end" },
      },
    });
    log("Created customer portal configuration");
  }

  const url = `${normalizedSite}/api/stripe/webhook`;
  const hooks = await stripe.webhookEndpoints.list({ limit: 100 });
  const existingHook = hooks.data.find((h) => h.url === url);
  if (existingHook) {
    const events = existingHook.enabled_events ?? [];
    const hasAll = events.includes("*") || WEBHOOK_EVENTS.every((e) => events.includes(e));
    if (!hasAll) {
      await stripe.webhookEndpoints.update(existingHook.id, { enabled_events: WEBHOOK_EVENTS });
      log(`Updated webhook events for ${url}.`);
    } else {
      log(`Webhook for ${url} already exists (its secret was written on first run).`);
    }
  } else {
    const hook = await stripe.webhookEndpoints.create({
      url,
      enabled_events: WEBHOOK_EVENTS,
    });
    if (hook.secret) writeWebhookSecret?.(hook.secret);
    log(`Created webhook for ${url}; STRIPE_WEBHOOK_SECRET saved to frontend/.env.local.`);
  }
  log("Done. Add STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY and DIGEST_FROM to Vercel (Production).");
}

const isMain = Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isMain) {
  const ENV = new URL("../.env.local", import.meta.url);
  const env = readFileSync(ENV, "utf8");
  const key = env.match(/^STRIPE_SECRET_KEY=(.+)$/m)?.[1]?.trim();
  if (!key) throw new Error("Put STRIPE_SECRET_KEY in frontend/.env.local first.");
  const site = process.argv[2] ?? "https://trackrjobs.ca";
  const stripe = new Stripe(key);
  await setupStripe({
    stripe,
    site,
    writeWebhookSecret: (secret) => {
      const line = `STRIPE_WEBHOOK_SECRET=${secret}`;
      writeFileSync(ENV, /^STRIPE_WEBHOOK_SECRET=.*$/m.test(env) ? env.replace(/^STRIPE_WEBHOOK_SECRET=.*$/m, line) : `${env.trimEnd()}\n${line}\n`);
    },
  });
}
