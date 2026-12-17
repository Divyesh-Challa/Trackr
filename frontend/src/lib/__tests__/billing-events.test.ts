import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { billingEventsFor } from "../billing-events";

// Intent (TRL-34 funnel-metrics): the webhook writes trial_started, trial_converted and
// subscription_canceled on the trialing, trialing to active and canceled transitions.
const ev = (type: string, status: string, previous?: string) =>
  ({ type, data: { object: { status }, ...(previous ? { previous_attributes: { status: previous } } : {}) } }) as unknown as Stripe.Event;

describe("billingEventsFor", () => {
  it("marks a new trialing subscription as a trial start", () => {
    expect(billingEventsFor(ev("customer.subscription.created", "trialing"))).toEqual(["trial_started"]);
  });
  it("does not count a subscription created without a trial", () => {
    expect(billingEventsFor(ev("customer.subscription.created", "active"))).toEqual([]);
  });
  it("marks trialing to active as the conversion", () => {
    expect(billingEventsFor(ev("customer.subscription.updated", "active", "trialing"))).toEqual(["trial_converted"]);
  });
  it("ignores other updates to an active subscription", () => {
    expect(billingEventsFor(ev("customer.subscription.updated", "active", "past_due"))).toEqual([]);
    expect(billingEventsFor(ev("customer.subscription.updated", "active"))).toEqual([]);
  });
  it("marks a move to canceled, and a deletion, as a cancellation", () => {
    expect(billingEventsFor(ev("customer.subscription.updated", "canceled", "active"))).toEqual(["subscription_canceled"]);
    expect(billingEventsFor(ev("customer.subscription.deleted", "canceled"))).toEqual(["subscription_canceled"]);
  });
  it("ignores non-subscription events", () => {
    expect(billingEventsFor(ev("invoice.paid", "active"))).toEqual([]);
  });
});
