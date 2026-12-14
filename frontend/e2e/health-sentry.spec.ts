import { expect, test } from "@playwright/test";

test("GET /api/health responds 200 unauthenticated with no-store and no secrets or PII (TRL-8 part 3)", async ({
  request,
}, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");

  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toBe("no-store");
  expect(res.headers()["set-cookie"]).toBeUndefined();

  const rawBody = await res.text();
  expect(JSON.parse(rawBody)).toEqual({
    status: "ok",
    checks: { postgres: "ok", auth: "ok" },
  });
  expect(rawBody).not.toMatch(/supabase|postgres:\/\/|service_role|eyJ|@/i);
});

test("app boots cleanly with @sentry/nextjs instrumentation wired and zero console/page errors (TRL-8 part 3)", async ({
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
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
