import { test, expect } from "@playwright/test";
import { signIn } from "./helpers";

test("instant alerts are offered as part of Pro", async ({ page }) => {
  await signIn(page, `alerts-${Date.now()}@example.com`);
  await page.goto("/profile");
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Instant alerts" }) });
  await expect(section.getByText("Instant alerts are part of Pro.")).toBeVisible();
  await expect(section.getByRole("link", { name: "Try Pro free for 7 days" })).toHaveAttribute("href", "/pricing");
});
