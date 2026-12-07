import { test, expect } from "@playwright/test";
import { signIn } from "./helpers";

test("the app shell's sidebar navigates and remembers being collapsed", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "the sidebar is tablet and up");
  await signIn(page, `shell-${Date.now()}@example.com`);

  const sidebar = page.getByRole("navigation", { name: "Main" });
  await expect(sidebar.getByRole("link", { name: "Tracker" })).toHaveAttribute("aria-current", "page");
  await sidebar.getByRole("link", { name: "Feed" }).click();
  await expect(page).toHaveURL(/\/discover/);
  await expect(sidebar.getByRole("link", { name: "Feed" })).toHaveAttribute("aria-current", "page");

  await page.getByRole("button", { name: "Collapse or expand the sidebar" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-sidebar", "collapsed");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-sidebar", "collapsed");
});

test("marketing pages keep the header instead of the sidebar", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByRole("button", { name: "Collapse or expand the sidebar" })).toHaveCount(0);
});

test("the phone tab bar folds while scrolling down and opens on scroll up", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "the tab bar is phone only");
  await signIn(page, `tabbar-${Date.now()}@example.com`);
  await page.goto("/discover");
  const bar = page.locator("nav#tab-bar");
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
