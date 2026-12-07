import { test, expect } from "@playwright/test";
import { signIn, servicePost, userIdFor } from "./helpers";

test("pricing offers the trial, and the board warns before the trial charges", async ({ page }) => {
  const email = `trial-${Date.now()}@example.com`;
  await signIn(page, email);

  await page.goto("/pricing");
  await expect(page.getByText("$7.99")).toBeVisible();
  await expect(page.getByText(/7 days free, then billed automatically/)).toBeVisible();

  // No banner while the trial has days to go.
  const user_id = await userIdFor(email);
  const [sub] = await servicePost("subscriptions", {
    user_id, status: "trialing", price_lookup_key: "trackr_pro_term",
    current_period_end: new Date(Date.now() + 5 * 86_400_000).toISOString(),
  });
  await page.goto("/board");
  await expect(page.getByRole("heading", { name: "Applications" })).toBeVisible();
  await expect(page.getByText(/Your free trial ends/)).toHaveCount(0);

  // A day left: the banner names the charge.
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  await fetch(`${process.env.SUPABASE_URL ?? "http://127.0.0.1:54321"}/rest/v1/subscriptions?user_id=eq.${sub.user_id}`, {
    method: "PATCH",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ current_period_end: new Date(Date.now() + 86_400_000).toISOString() }),
  });
  await page.reload();
  await expect(page.getByRole("status").filter({ hasText: "Your free trial ends" })).toContainText("$29 CAD / 4 months");
  await expect(page.getByRole("button", { name: "Manage billing" })).toBeVisible();
});
