import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const SECTIONS = [
  ["Account", "account"],
  ["Application answers", "answers"],
  ["Alerts & digest", "alerts"],
  ["What Trackr remembers", "memory"],
  ["Extension & API", "extension"],
  ["Referrals", "referrals"],
  ["Leaderboard", "leaderboard"],
  ["Plan & usage", "plan"],
] as const;

test("every settings section is reachable from the list", async ({ page }, info) => {
  await signIn(page, `settings-${info.project.name}-${Date.now()}@example.com`);
  await page.goto("/settings");
  const mobile = info.project.name === "mobile";
  if (!mobile) await expect(page).toHaveURL(/\/settings\/account$/);
  for (const [label, slug] of SECTIONS) {
    // Phones push each section from the /settings list and come back with the back link.
    if (mobile) await page.goto("/settings");
    await page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(new RegExp(`/settings/${slug}$`));
    await expect(page.getByRole("heading", { level: 1, name: label })).toBeVisible();
    if (mobile) await expect(page.getByRole("link", { name: "Settings", exact: true })).toBeVisible();
  }
});

test("old /profile links land in the matching section", async ({ page }, info) => {
  await signIn(page, `settings-old-${info.project.name}-${Date.now()}@example.com`);
  await page.goto("/profile#alerts-heading");
  await expect(page).toHaveURL(/\/settings\/alerts#alerts-heading$/);
  await page.goto("/profile#api-tokens-heading");
  await expect(page).toHaveURL(/\/settings\/extension#api-tokens-heading$/);
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/settings\/account$/);
  const res = await page.goto("/settings/nope");
  expect(res?.status()).toBe(404);
});

test("plan and usage shows the Free plan with a meter", async ({ page }, info) => {
  await signIn(page, `settings-plan-${info.project.name}-${Date.now()}@example.com`);
  await page.goto("/settings/plan");
  await expect(page.getByText("Free", { exact: true })).toBeVisible();
  await expect(page.getByRole("meter").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "See Pro" })).toHaveAttribute("href", "/pricing");
});
