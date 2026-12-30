import { describe, expect, it, vi } from "vitest";
import { isRelayRequest, relayToPostHog } from "../posthog-relay";

// Intent (TRL-135 posthog-analytics): events travel on a first-party path that the Worker forwards to us.i.posthog.com.
describe("PostHog relay", () => {
  it("matches only the relay path", () => {
    expect(isRelayRequest(new URL("https://trackrjobs.ca/rx/e/"))).toBe(true);
    expect(isRelayRequest(new URL("https://trackrjobs.ca/rx"))).toBe(true);
    expect(isRelayRequest(new URL("https://trackrjobs.ca/rxx"))).toBe(false);
    expect(isRelayRequest(new URL("https://trackrjobs.ca/discover"))).toBe(false);
  });

  it("forwards an event to the US ingest host without cookies and with the client IP", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { headers: { "set-cookie": "ph=1", "content-type": "application/json" } }));
    const req = new Request("https://trackrjobs.ca/rx/e/?ip=0&v=4", {
      method: "POST",
      body: '{"event":"apply_click"}',
      headers: { cookie: "sb=secret", "cf-connecting-ip": "203.0.113.9" },
    });
    const res = await relayToPostHog(req, fetcher as unknown as typeof fetch);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://us.i.posthog.com/e/?ip=0&v=4");
    const sent = init.headers as Headers;
    expect(sent.get("cookie")).toBeNull();
    expect(sent.get("x-forwarded-for")).toBe("203.0.113.9");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("content-type")).toBe("application/json");
  });

  it("sends static script requests to the assets host", async () => {
    const fetcher = vi.fn(async () => new Response("js"));
    await relayToPostHog(new Request("https://trackrjobs.ca/rx/static/array.js"), fetcher as unknown as typeof fetch);
    expect((fetcher.mock.calls[0] as unknown as [string])[0]).toBe("https://us-assets.i.posthog.com/static/array.js");
  });
});
