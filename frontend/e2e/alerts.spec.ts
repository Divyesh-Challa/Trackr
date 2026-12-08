import { test, expect } from "@playwright/test";
import { signIn } from "./helpers";

test("free accounts get a daily taste of instant alerts", async ({ page }) => {
  await signIn(page, `alerts-${Date.now()}@example.com`);
  await page.goto("/settings/alerts");
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Instant alerts" }) });
  await expect(section.getByText(/first 3 matching alerts each day/)).toBeVisible();
  await expect(section.getByRole("link", { name: "Pro gets every one" })).toHaveAttribute("href", "/pricing");
});
