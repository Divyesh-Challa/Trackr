import { expect, test } from "@playwright/test";

const STEPS = ["Find", "Tailor", "Apply", "Track"];

test("the walkthrough steps through the loop, then Free vs Pro", async ({ page }) => {
  await page.goto("/");
  const tabs = page.getByRole("tablist", { name: "How it works" });
  for (const s of STEPS) await expect(tabs.getByRole("tab", { name: new RegExp(s) })).toBeVisible();
  await tabs.getByRole("tab", { name: /Apply/ }).click();
  await expect(tabs.getByRole("tab", { name: /Apply/ })).toHaveAttribute("aria-selected", "true");
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByText("You press it. Trackr never does.")).toBeVisible();
  // Pause holds it past one step's length.
  await page.getByRole("button", { name: "Pause walkthrough" }).click();
  await page.waitForTimeout(6000);
  await expect(tabs.getByRole("tab", { name: /Apply/ })).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByText("alex-chen-shopify.pdf")).toBeVisible();
  await expect(page.getByRole("link", { name: "See every feature" })).toHaveAttribute("href", "/features");
  const table = page.getByRole("table", { name: "Per month" });
  await expect(table.getByRole("row", { name: /Résumé tailoring 1 30/ })).toBeVisible();
  await expect(table.getByRole("row", { name: /Job fit reviews Pro only 300/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Read before you apply." })).toBeVisible();
});

test("it plays on its own as soon as the page loads, even with the pointer on it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tabpanel").hover();
  await expect(page.getByRole("tab", { name: /Tailor/ })).toHaveAttribute("aria-selected", "true", { timeout: 8000 });
});

test("no sideways scroll at 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("reduced motion shows each step finished and never advances on its own", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByText("Seen 4 min after posting")).toBeVisible();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(6500);
  await expect(page.getByRole("tab", { name: /Find/ })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: /Track/ }).click();
  await expect(panel.getByText("Applied today · receipt saved")).toBeVisible();
  expect(await page.locator(".walk-bar").count()).toBe(0);
});
