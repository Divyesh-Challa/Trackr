import { test, expect } from "@playwright/test";
import { signIn, servicePost, userIdFor } from "./helpers";

test("an invite link gives both people a month of Pro once the friend tracks a job", async ({ page, browser }) => {
  const stamp = Date.now();
  await signIn(page, `referrer-${stamp}@example.com`);
  await page.goto("/settings/referrals");
  const link = await page.getByLabel("Your invite link").inputValue();
  expect(link).toMatch(/\/\?ref=[a-z0-9]{8}$/);
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Invite friends, get Pro" }) });
  await expect(section).toContainText("No friends have joined yet.");

  // The friend opens the link in their own browser and signs up.
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(new URL(link).pathname + new URL(link).search);
  const friendEmail = `referee-${stamp}@example.com`;
  await signIn(friend, friendEmail);

  await page.reload();
  await expect(section).toContainText("1 joined · 0 earned you a month.");

  // Setup was finished (skipped) at sign-in; tracking a first job pays out.
  await servicePost("applications", { user_id: await userIdFor(friendEmail), company_name: "Acme", role_title: "SWE Intern" });
  await page.reload();
  await expect(section).toContainText("1 joined · 1 earned you a month.");
  await expect(section).toContainText("Free Pro until");
});
