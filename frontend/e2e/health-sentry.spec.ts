import { expect, test } from "@playwright/test";

test("GET /api/health responds 200 unauthenticated with no-store and no cookies", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");

  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toBe("no-store");
  expect(res.headers()["set-cookie"]).toBeUndefined();
  expect(await res.json()).toEqual({
    status: "ok",
    checks: { postgres: "ok", auth: "ok" },
  });
});

test("browser loads @sentry/nextjs client SDK from instrumentation-client with PII scrubbing enabled", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();

  const sentryState = await page.evaluate(() => {
    type CarrierScope = { getClient?: () => { getOptions?: () => { dataCollection?: unknown } } | undefined };
    type SentryCarrier = {
      version?: string;
      [version: string]:
        | { defaultCurrentScope?: CarrierScope; defaultIsolationScope?: CarrierScope }
        | string
        | undefined;
    };
    const carrier = (window as Window & { __SENTRY__?: SentryCarrier }).__SENTRY__;
    const version = typeof carrier?.version === "string" ? carrier.version : null;
    const entry = version && carrier ? carrier[version] : null;
    const scoped = entry && typeof entry === "object" ? entry : null;
    const client = scoped?.defaultCurrentScope?.getClient?.() ?? scoped?.defaultIsolationScope?.getClient?.();
    return {
      version,
      hasClient: Boolean(client),
      dataCollection: client?.getOptions?.()?.dataCollection ?? null,
    };
  });

  expect(sentryState.version).toBeTruthy();
  expect(sentryState.hasClient).toBe(true);
  expect(sentryState.dataCollection).toEqual({
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
  });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
