import { test, expect } from "@playwright/test";
import { signIn, serviceGet, userIdFor } from "./helpers";
import { unsubscribeToken } from "../src/lib/digest";

const CRON_SECRET = process.env.CRON_SECRET ?? "";
const optIn = async (id: string) => (await serviceGet(`profiles?id=eq.${id}&select=digest_opt_in`))[0].digest_opt_in;

test("the daily digest can be turned off in the profile and from the email link", async ({ page, request }) => {
  test.skip(!CRON_SECRET, "Set CRON_SECRET for the app and the test");
  const email = `digest-${Date.now()}@example.com`;
  await signIn(page, email);
  const id = await userIdFor(email);

  await page.goto("/settings/alerts");
  const box = page.getByRole("checkbox", { name: /Email me each morning/ });
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect.poll(() => optIn(id)).toBe(false);
  await box.check();
  await expect.poll(() => optIn(id)).toBe(true);

  // A forged link does nothing; the real one unsubscribes without signing in.
  expect((await request.get(`/api/digest/unsubscribe?u=${id}&t=forged`)).status()).toBe(400);
  expect(await optIn(id)).toBe(true);
  const anon = await page.context().browser()!.newPage();
  await anon.goto(`/api/digest/unsubscribe?u=${id}&t=${unsubscribeToken(id, CRON_SECRET)}`);
  await expect(anon.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();
  expect(await optIn(id)).toBe(false);
});

test("the digest cron needs the secret and stays idle until email is configured", async ({ request }) => {
  test.skip(!CRON_SECRET, "Set CRON_SECRET for the app and the test");
  expect((await request.post("/api/cron/digest")).status()).toBe(401);
  expect((await request.post("/api/cron/digest", { headers: { Authorization: "Bearer wrong" } })).status()).toBe(401);
  const res = await request.post("/api/cron/digest", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  expect(res.status()).toBe(503);
});
