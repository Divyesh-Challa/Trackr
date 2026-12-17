import { test, expect } from "@playwright/test";
import { signIn, serviceGet, servicePost, userIdFor } from "./helpers";

// The browser is in Vancouver, so the app saves that as the user's timezone.
test.use({ timezoneId: "America/Vancouver" });

test("pricing offers the trial, and the board warns before the trial charges, dated in the user's timezone", async ({ page }) => {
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

  // Inside the notice window, ending on a Vancouver evening: 04:30 UTC is 8:30 PM (9:30 PM in
  // summer) the day before there. The server renders in UTC (CI, Vercel), where it is already the next day.
  const charge = new Date();
  charge.setUTCHours(24 + 4, 30, 0, 0);
  const day = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-CA", { ...o, timeZone: "UTC" });
  const eve = new Date(charge.getTime() - 86_400_000);
  await expect.poll(async () => (await serviceGet(`profiles?id=eq.${user_id}&select=timezone`))[0].timezone).toBe("America/Vancouver");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  await fetch(`${process.env.SUPABASE_URL ?? "http://127.0.0.1:54321"}/rest/v1/subscriptions?user_id=eq.${sub.user_id}`, {
    method: "PATCH",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ current_period_end: charge.toISOString() }),
  });
  await page.reload();
  const banner = page.getByRole("status").filter({ hasText: "Your free trial ends" });
  await expect(banner).toContainText(`Your free trial ends ${day(eve, { weekday: "long", month: "long", day: "numeric" })}.`);
  await expect(banner).toContainText("$29 CAD / 4 months");
  await expect(page.getByRole("button", { name: "Manage billing" })).toBeVisible();

  await page.goto("/pricing");
  await expect(page.getByText(/You're on the free trial/)).toHaveText(
    `You're on the free trial · first charge ${day(eve, { month: "long", day: "numeric", year: "numeric" })}`,
  );
});
