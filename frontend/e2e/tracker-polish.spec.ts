import { expect, test } from "@playwright/test";
import { serviceGet, servicePost, signIn, userIdFor } from "./helpers";

test("receipt badge opens the Receipts tab; Insights tab shows the applied count", async ({ page }, info) => {
  const email = `e2e-polish-${Date.now()}@test.local`;
  await signIn(page, email);
  const csv = "Company Name,Job Title,Stage,Date Applied\nShopify,Polish Intern,applied,2026-09-30\nRBC,Plain Co-op,interviewing,2026-10-02\nCohere,Saved Role,wishlist,\n";
  await page.locator('input[type="file"]').setInputFiles({ name: "apps.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText(/Imported 3 applications/)).toBeVisible();

  const userId = await userIdFor(email);
  const [app] = await serviceGet(`applications?user_id=eq.${userId}&role_title=eq.Polish%20Intern&select=id`);
  await servicePost("application_submissions", { user_id: userId, application_id: app.id, answers: [], source: "extension" });

  await page.reload();
  if (info.project.name !== "desktop") await page.getByRole("tab", { name: /Applied/ }).click();
  const badges = page.getByRole("button", { name: /^Receipt for/ });
  await expect(badges).toHaveCount(1);
  await badges.click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("tab", { name: "Receipts" })).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press("Escape");
  // Two of the three rows have left the wishlist.
  await page.getByRole("tab", { name: "Insights, 2 applied" }).click();
  await expect(page.getByText("How far your applications got")).toBeVisible();

  await page.goto("/board?view=insights");
  await expect(page.getByRole("tab", { name: "Insights, 2 applied" })).toHaveAttribute("aria-selected", "true");
});
