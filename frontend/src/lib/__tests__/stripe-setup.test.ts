import { describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

vi.mock("server-only", () => ({}));

import { PLANS } from "../stripe";
import { PRICES, RETIRED, WEBHOOK_EVENTS, setupStripe } from "../../../scripts/stripe-setup.mjs";

type FakeStripe = {
  prices: { list: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  products: { create: ReturnType<typeof vi.fn> };
  billingPortal: { configurations: { list: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> } };
  webhookEndpoints: { list: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
};

function makeFakeStripe(overrides?: {
  prices?: Array<Record<string, unknown>>;
  portalConfigs?: Array<Record<string, unknown>>;
  webhooks?: Array<Record<string, unknown>>;
}): FakeStripe {
  return {
    prices: {
      list: vi.fn().mockResolvedValue({ data: overrides?.prices ?? [] }),
      create: vi.fn().mockResolvedValue({ id: "price_new" }),
      update: vi.fn().mockResolvedValue({}),
    },
    products: {
      create: vi.fn().mockResolvedValue({ id: "prod_trackr" }),
    },
    billingPortal: {
      configurations: {
        list: vi.fn().mockResolvedValue({ data: overrides?.portalConfigs ?? [] }),
        create: vi.fn().mockResolvedValue({ id: "bpc_1" }),
      },
    },
    webhookEndpoints: {
      list: vi.fn().mockResolvedValue({ data: overrides?.webhooks ?? [] }),
      create: vi.fn().mockResolvedValue({ id: "we_new", secret: "whsec_generated" }),
      update: vi.fn().mockResolvedValue({ id: "we_existing" }),
    },
  };
}

describe("stripe-setup.mjs", () => {
  it("defines 799, 2900, and 8000 CAD cent prices matching PLANS, keeps trackr_pro_yearly retired, and subscribes to trial_will_end", () => {
    const monthly = PRICES.find((p: { lookup_key: string }) => p.lookup_key === PLANS.monthly.lookupKey);
    const term = PRICES.find((p: { lookup_key: string }) => p.lookup_key === PLANS.term.lookupKey);
    const year = PRICES.find((p: { lookup_key: string }) => p.lookup_key === PLANS.year.lookupKey);
    expect(monthly).toMatchObject({ unit_amount: 799, recurring: { interval: "month", interval_count: 1 } });
    expect(term).toMatchObject({ unit_amount: 2900, recurring: { interval: "month", interval_count: 4 } });
    expect(year).toMatchObject({ unit_amount: 8000, recurring: { interval: "year", interval_count: 1 }, nickname: "Pro year" });
    expect(RETIRED).toContain("trackr_pro_yearly");
    expect(WEBHOOK_EVENTS).toContain("customer.subscription.trial_will_end");
  });

  it("creates product, 799/2900/8000 CAD prices, portal config, and trial_will_end webhook on a fresh account", async () => {
    const stripe = makeFakeStripe();
    const savedSecrets: string[] = [];
    await setupStripe({
      stripe: stripe as unknown as Stripe,
      site: "https://trackr.example/",
      writeWebhookSecret: (s: string) => {
        savedSecrets.push(s);
      },
      log: () => {},
    });

    expect(stripe.products.create).toHaveBeenCalledTimes(1);
    expect(stripe.prices.create).toHaveBeenCalledWith(expect.objectContaining({
      lookup_key: "trackr_pro_monthly",
      unit_amount: 799,
      currency: "cad",
      transfer_lookup_key: true,
      product: "prod_trackr",
    }));
    expect(stripe.prices.create).toHaveBeenCalledWith(expect.objectContaining({
      lookup_key: "trackr_pro_term",
      unit_amount: 2900,
      currency: "cad",
      transfer_lookup_key: true,
      product: "prod_trackr",
    }));
    expect(stripe.prices.create).toHaveBeenCalledWith(expect.objectContaining({
      lookup_key: "trackr_pro_year",
      unit_amount: 8000,
      recurring: { interval: "year", interval_count: 1 },
      nickname: "Pro year",
      currency: "cad",
      transfer_lookup_key: true,
      product: "prod_trackr",
    }));
    expect(stripe.webhookEndpoints.create).toHaveBeenCalledWith({
      url: "https://trackr.example/api/stripe/webhook",
      enabled_events: expect.arrayContaining([
        "checkout.session.completed",
        "customer.subscription.created",
        "customer.subscription.updated",
        "customer.subscription.deleted",
        "customer.subscription.trial_will_end",
      ]),
    });
    expect(savedSecrets).toEqual(["whsec_generated"]);
  });

  it("replaces stale 800/2500 prices, archives retired yearly price, and adds trial_will_end to an existing webhook", async () => {
    const stripe = makeFakeStripe({
      prices: [
        { id: "price_old_m", product: "prod_existing", lookup_key: "trackr_pro_monthly", unit_amount: 800, recurring: { interval: "month", interval_count: 1 }, active: true },
        { id: "price_old_t", product: "prod_existing", lookup_key: "trackr_pro_term", unit_amount: 2500, recurring: { interval: "month", interval_count: 4 }, active: true },
        { id: "price_old_y", product: "prod_existing", lookup_key: "trackr_pro_yearly", unit_amount: 14400, recurring: { interval: "year", interval_count: 1 }, active: true },
      ],
      portalConfigs: [{ id: "bpc_existing" }],
      webhooks: [{
        id: "we_existing",
        url: "https://trackr.example/api/stripe/webhook",
        enabled_events: ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"],
      }],
    });

    await setupStripe({ stripe: stripe as unknown as Stripe, site: "https://trackr.example", log: () => {} });

    expect(stripe.products.create).not.toHaveBeenCalled();
    expect(stripe.prices.create).toHaveBeenCalledTimes(3);
    expect(stripe.prices.create).toHaveBeenCalledWith(expect.objectContaining({
      lookup_key: "trackr_pro_year",
      unit_amount: 8000,
      recurring: { interval: "year", interval_count: 1 },
      nickname: "Pro year",
      currency: "cad",
    }));
    expect(stripe.prices.update).toHaveBeenCalledWith("price_old_m", { active: false });
    expect(stripe.prices.update).toHaveBeenCalledWith("price_old_t", { active: false });
    expect(stripe.prices.update).toHaveBeenCalledWith("price_old_y", { active: false });
    expect(stripe.webhookEndpoints.create).not.toHaveBeenCalled();
    expect(stripe.webhookEndpoints.update).toHaveBeenCalledWith("we_existing", {
      enabled_events: expect.arrayContaining(["customer.subscription.trial_will_end"]),
    });
  });

  it("is a no-op when prices and webhook events are already aligned", async () => {
    const stripe = makeFakeStripe({
      prices: [
        { id: "price_m", product: "prod_existing", lookup_key: "trackr_pro_monthly", unit_amount: 799, recurring: { interval: "month", interval_count: 1 }, active: true },
        { id: "price_t", product: "prod_existing", lookup_key: "trackr_pro_term", unit_amount: 2900, recurring: { interval: "month", interval_count: 4 }, active: true },
        { id: "price_y", product: "prod_existing", lookup_key: "trackr_pro_year", unit_amount: 8000, recurring: { interval: "year", interval_count: 1 }, active: true },
      ],
      portalConfigs: [{ id: "bpc_existing" }],
      webhooks: [{
        id: "we_existing",
        url: "https://trackr.example/api/stripe/webhook",
        enabled_events: WEBHOOK_EVENTS,
      }],
    });

    await setupStripe({ stripe: stripe as unknown as Stripe, site: "https://trackr.example", log: () => {} });

    expect(stripe.prices.create).not.toHaveBeenCalled();
    expect(stripe.prices.update).not.toHaveBeenCalled();
    expect(stripe.webhookEndpoints.create).not.toHaveBeenCalled();
    expect(stripe.webhookEndpoints.update).not.toHaveBeenCalled();
  });
});
