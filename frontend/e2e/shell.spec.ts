import { test, expect } from "@playwright/test";
import { signIn } from "./helpers";

test("the loop tabs navigate, light the stage on every tool in it and show its tools", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "the stage tabs are tablet and up");
  await signIn(page, `shell-${Date.now()}@example.com`);

  const main = page.getByRole("navigation", { name: "Main" });
  await expect(main.getByRole("link", { name: /^Track/ })).toHaveAttribute("aria-current", "page");
  const trackTools = page.getByRole("navigation", { name: "Track tools" });
  await trackTools.getByRole("link", { name: "Insights" }).click();
  await expect(page).toHaveURL(/view=insights/);
  await expect(trackTools.getByRole("link", { name: "Insights" })).toHaveAttribute("aria-current", "page");

  await main.getByRole("link", { name: /^Find/ }).click();
  await expect(page).toHaveURL(/\/discover/);
  await page.getByRole("navigation", { name: "Find tools" }).getByRole("link", { name: "Companies" }).click();
  await expect(page).toHaveURL(/\/companies/);
  await expect(main.getByRole("link", { name: /^Find/ })).toHaveAttribute("aria-current", "page");

  await main.getByRole("link", { name: /^Apply/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ready to apply" })).toBeVisible();

  // Everything outside the loop sits behind the avatar.
  await page.getByRole("button", { name: "Account and more" }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings\/account/);
});

test("⌘K lists every feature, including the ones outside the tabs", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keyboard shortcut");
  await signIn(page, `palette-${Date.now()}@example.com`);
  await page.keyboard.press("ControlOrMeta+k");
  const list = page.getByRole("listbox", { name: "Results" });
  for (const name of ["Interview practice", "Companies", "Insights", "Autofill extension", "Use Trackr in your AI assistant", "Guides & reports"]) {
    await expect(list.getByRole("option", { name: new RegExp(name) })).toBeVisible();
  }
});

test("marketing pages keep the header instead of the loop tabs", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByRole("navigation", { name: "Track tools" })).toHaveCount(0);
  await expect(page.locator("nav#tab-bar")).toHaveCount(0);
});

test("the phone tab bar holds the loop and folds while scrolling down", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "the tab bar is phone only");
  await signIn(page, `tabbar-${Date.now()}@example.com`);
  await page.goto("/discover");
  const bar = page.locator("nav#tab-bar");
  await expect(bar.getByRole("link", { name: "Find" })).toHaveAttribute("aria-current", "page");
  await expect(bar).toHaveAttribute("data-compact", "false");

  // Offsets come from the page's real height, which depends on how many jobs the feed has.
  await page.setViewportSize({ width: 375, height: 420 });
  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  expect(max).toBeGreaterThan(200);
  await page.evaluate((y) => window.scrollTo(0, y), max);
  await expect(bar).toHaveAttribute("data-compact", "true");
  await page.evaluate((y) => window.scrollTo(0, y), max - 80);
  await expect(bar).toHaveAttribute("data-compact", "false");
});
