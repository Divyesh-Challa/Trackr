import { test, expect } from "@playwright/test";
import { signIn, serviceGet, userIdFor } from "./helpers";

test("a sign-up from a tagged link records its source and today's activity", async ({ page }) => {
  const email = `utm-${Date.now()}@example.com`;
  await page.goto("/pricing?utm_source=reddit&utm_medium=social&utm_campaign=launch");
  await signIn(page, email);
  const id = await userIdFor(email);

  const [source] = await serviceGet(`signup_sources?user_id=eq.${id}&select=source,medium,campaign,landing`);
  expect(source).toEqual({ source: "reddit", medium: "social", campaign: "launch", landing: "/pricing" });
  await expect.poll(async () => (await serviceGet(`user_activity?user_id=eq.${id}&select=day`)).length).toBe(1);
});
