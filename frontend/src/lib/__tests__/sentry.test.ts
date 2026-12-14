import { afterEach, describe, expect, it, vi } from "vitest";
import type { Envelope, Event } from "@sentry/core";

const TEST_DSN = "https://public@o123456.ingest.us.sentry.io/789012";
const SYNTHETIC_COOKIE = "sb-access-token=super-secret-jwt";
const SYNTHETIC_AUTH = "Bearer super-secret-bearer";
const SYNTHETIC_IP = "203.0.113.42";
const SYNTHETIC_UA = "TrackrPiiProbe/1.0";
const EXPECTED_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
};

describe("@sentry/nextjs client, server, and edge initialization and PII scrubbing", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.doUnmock("@sentry/nextjs");
    vi.restoreAllMocks();
  });

  for (const [label, modulePath] of [
    ["client (instrumentation-client)", "@/instrumentation-client"],
    ["server (sentry.server.config)", "@/sentry.server.config"],
    ["edge (sentry.edge.config)", "@/sentry.edge.config"],
  ] as const) {
    it(`keeps ${label} disabled when NEXT_PUBLIC_SENTRY_DSN is unset`, async () => {
      const init = vi.fn();
      vi.doMock("@sentry/nextjs", () => ({
        init,
        captureRouterTransitionStart: vi.fn(),
        captureRequestError: vi.fn(),
      }));
      vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");

      await import(modulePath);

      expect(init).toHaveBeenCalledTimes(1);
      expect(init).toHaveBeenCalledWith(
        expect.objectContaining({
          enabled: false,
          dataCollection: EXPECTED_DATA_COLLECTION,
        }),
      );
    });

    it(`enables ${label} with strict PII scrubbing when NEXT_PUBLIC_SENTRY_DSN is set`, async () => {
      const init = vi.fn();
      const captureRouterTransitionStart = vi.fn();
      vi.doMock("@sentry/nextjs", () => ({
        init,
        captureRouterTransitionStart,
        captureRequestError: vi.fn(),
      }));
      vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", TEST_DSN);

      const mod = await import(modulePath);

      expect(init).toHaveBeenCalledTimes(1);
      expect(init).toHaveBeenCalledWith(
        expect.objectContaining({
          dsn: TEST_DSN,
          enabled: true,
          dataCollection: EXPECTED_DATA_COLLECTION,
        }),
      );
      if (modulePath === "@/instrumentation-client") {
        expect(mod.onRouterTransitionStart).toBe(captureRouterTransitionStart);
      }
    });
  }

  it("instrumentation.register loads server config on nodejs and edge config on edge, and wires onRequestError", async () => {
    const init = vi.fn();
    const captureRequestError = vi.fn();
    vi.doMock("@sentry/nextjs", () => ({
      init,
      captureRequestError,
    }));
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", TEST_DSN);

    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const nodeInst = await import("@/instrumentation");
    expect(nodeInst.onRequestError).toBe(captureRequestError);
    await nodeInst.register();
    expect(init).toHaveBeenCalledTimes(1);
    expect(init).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dsn: TEST_DSN,
        enabled: true,
        dataCollection: EXPECTED_DATA_COLLECTION,
      }),
    );

    vi.resetModules();
    init.mockClear();
    vi.doMock("@sentry/nextjs", () => ({
      init,
      captureRequestError,
    }));
    vi.stubEnv("NEXT_RUNTIME", "edge");
    const edgeInst = await import("@/instrumentation");
    await edgeInst.register();
    expect(init).toHaveBeenCalledTimes(1);
    expect(init).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dsn: TEST_DSN,
        enabled: true,
        dataCollection: EXPECTED_DATA_COLLECTION,
      }),
    );
  });

  it("real @sentry/nextjs SDK scrubs user info, cookies, and request headers under the configured dataCollection policy", async () => {
    const Sentry = await import("@sentry/nextjs");
    const envelopes: Envelope[] = [];

    Sentry.init({
      dsn: "http://public@127.0.0.1:9999/1",
      enabled: true,
      dataCollection: EXPECTED_DATA_COLLECTION,
      tracesSampleRate: 0,
      transport: () => ({
        send: async (envelope: Envelope) => {
          envelopes.push(envelope);
          return { statusCode: 200 };
        },
        flush: async () => true,
      }),
    });

    try {
      const client = Sentry.getClient();
      expect(client).toBeDefined();
      expect(client?.getDataCollectionOptions()).toMatchObject({
        userInfo: false,
        cookies: false,
        httpHeaders: { request: false, response: false },
        httpBodies: [],
      });

      Sentry.captureRequestError(
        new Error("sentry-pii-scrub-probe"),
        {
          path: "/board",
          method: "POST",
          headers: {
            cookie: SYNTHETIC_COOKIE,
            authorization: SYNTHETIC_AUTH,
            "x-forwarded-for": SYNTHETIC_IP,
            "user-agent": SYNTHETIC_UA,
          },
        },
        {
          routerKind: "App Router",
          routePath: "/board",
          routeType: "route",
        },
      );

      await Sentry.flush(2_000);
      expect(envelopes.length).toBeGreaterThanOrEqual(1);

      const serialized = JSON.stringify(envelopes);
      expect(serialized).toContain("sentry-pii-scrub-probe");
      expect(serialized).not.toContain(SYNTHETIC_COOKIE);
      expect(serialized).not.toContain(SYNTHETIC_AUTH);
      expect(serialized).not.toContain(SYNTHETIC_IP);
      expect(serialized).not.toContain(SYNTHETIC_UA);

      const eventItem = envelopes[0]?.[1]?.[0]?.[1] as Event | undefined;
      expect(eventItem?.user).toBeUndefined();
      expect(eventItem?.request?.cookies).toBeUndefined();
      expect(eventItem?.request?.headers).toBeUndefined();
      expect(eventItem?.request?.data).toBeUndefined();
    } finally {
      await Sentry.close(2_000);
    }
  });
});
