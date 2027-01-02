import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { captureServerEvent, visitorFrom } from "../analytics-server";

// Intent (server events to PostHog): pricing_view, checkout_start and the Stripe webhook's trial events reach PostHog
// cookieless like the browser's events, with no user id, email or person profile.
const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

type Sent = { url: string; body: { api_key: string; event: string; distinct_id: string; properties: Record<string, unknown> } };

function sent(fetcher: ReturnType<typeof vi.fn>, call = 0): Sent {
  const [url, init] = fetcher.mock.calls[call] as [string, RequestInit];
  return { url, body: JSON.parse(init.body as string) };
}

describe("captureServerEvent", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_POSTHOG_KEY = "phc_trackr_public_token";
  });
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
    vi.restoreAllMocks();
  });

  it("sends a visitor's event in cookieless mode with only the IP, user agent and host PostHog hashes", async () => {
    const fetcher = vi.fn(async () => new Response('{"status":1}'));
    const visitor = visitorFrom(
      new Headers({ "cf-connecting-ip": "203.0.113.9", "user-agent": CHROME_MAC, host: "trackrjobs.ca", cookie: "sb-access-token=secret" }),
    );

    await captureServerEvent("checkout_start", { plan: "year" }, visitor, fetcher as unknown as typeof fetch);

    const { url, body } = sent(fetcher);
    expect(url).toBe("https://us.i.posthog.com/i/v0/e/");
    expect(body).toMatchObject({ api_key: "phc_trackr_public_token", event: "checkout_start", distinct_id: "$posthog_cookieless" });
    expect(body.properties).toEqual({
      plan: "year",
      $process_person_profile: false,
      $cookieless_mode: true,
      $ip: "203.0.113.9",
      $raw_user_agent: CHROME_MAC,
      $host: "trackrjobs.ca",
    });
  });

  it("sends an event with no visitor as an anonymous event under a fresh id each time", async () => {
    const fetcher = vi.fn(async () => new Response('{"status":1}'));

    await captureServerEvent("trial_started", {}, null, fetcher as unknown as typeof fetch);
    await captureServerEvent("trial_started", {}, null, fetcher as unknown as typeof fetch);

    const first = sent(fetcher, 0).body;
    const second = sent(fetcher, 1).body;
    expect(first.event).toBe("trial_started");
    expect(first.properties).toEqual({ $process_person_profile: false, $geoip_disable: true });
    expect(first.distinct_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(second.distinct_id).not.toBe(first.distinct_id);
  });

  it("finds no visitor in a request without Cloudflare's client IP, since cookieless mode would drop its event", () => {
    expect(visitorFrom(new Headers({ "user-agent": CHROME_MAC, host: "localhost:3000" }))).toBeNull();
  });

  it("sends nothing until the PostHog key is set", async () => {
    delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
    const fetcher = vi.fn(async () => new Response('{"status":1}'));

    await captureServerEvent("pricing_view", { from: "nav" }, null, fetcher as unknown as typeof fetch);

    expect(fetcher).not.toHaveBeenCalled();
  });

  it("logs and resolves when PostHog refuses the event or cannot be reached, so checkout and the webhook carry on", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      captureServerEvent("checkout_start", { plan: "monthly" }, null, (async () => new Response("bad", { status: 400 })) as typeof fetch),
    ).resolves.toBeUndefined();
    await expect(
      captureServerEvent("checkout_start", { plan: "monthly" }, null, (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch),
    ).resolves.toBeUndefined();

    expect(logged).toHaveBeenCalledTimes(2);
    expect(logged.mock.calls[0][0]).toBe("captureServerEvent checkout_start failed: HTTP 400");
  });
});
