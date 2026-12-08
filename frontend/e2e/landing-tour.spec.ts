import { expect, test } from "@playwright/test";

const CHAPTERS = ["Find", "Prep", "Apply", "Track", "Grow"];
// One link per feature in the feature map (and the extras the tour adds).
const FEATURES: [string, string][] = [
  ["Live feed", "/discover"],
  ["Companies", "/companies"],
  ["Alerts and daily digest", "/settings/alerts"],
  ["Scout", "/discover"],
  ["Résumé and honest tailoring", "/resume"],
  ["Interview practice", "/practice"],
  ["What Trackr remembers", "/settings/memory"],
  ["Ready to apply", "/apply"],
  ["Autofill extension", "/extension"],
  ["Use it from your AI assistant", "/mcp"],
  ["Receipts", "/apply"],
  ["Tracker", "/board"],
  ["Insights", "/board?view=insights"],
  ["Streaks and leaderboard", "/settings/leaderboard"],
  ["Referrals", "/settings/referrals"],
  ["Monthly hiring reports", "/blog"],
  ["Guides", "/blog"],
];

test("the tour covers every chapter and feature, then Free vs Pro", async ({ page }) => {
  await page.goto("/");
  for (const c of CHAPTERS) await expect(page.getByRole("heading", { level: 3, name: c, exact: true })).toBeAttached();
  const tour = page.locator("#how");
  for (const [name, href] of FEATURES) {
    const link = tour.getByRole("heading", { level: 4 }).getByRole("link", { name, exact: true });
    await expect(link, name).toBeAttached();
    expect(await link.getAttribute("href"), name).toContain(href);
  }
  await page.getByRole("navigation", { name: "Tour chapters" }).getByRole("link", { name: "Apply" }).click();
  await expect(page).toHaveURL(/#tour-apply$/);
  const table = page.getByRole("table");
  await expect(table.getByRole("row", { name: /Résumé tailoring 1 30/ })).toBeVisible();
  await expect(table.getByRole("row", { name: /Job fit reviews Pro only 300/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /What Canadian tech is hiring/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "All guides and reports" })).toBeVisible();
});

test("no sideways scroll at 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // The page may clip overflow, so also check no tour card pokes past the viewport.
  const wide = await page.evaluate(() => [...document.querySelectorAll("#how li")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length);
  expect(wide).toBe(0);
});

test("reduced motion shows the whole tour, rail full", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  for (const c of CHAPTERS) {
    const s = page.locator(`#tour-${c.toLowerCase()}`);
    await s.scrollIntoViewIfNeeded();
    await expect(s.getByRole("heading", { level: 3 })).toBeVisible();
  }
  const fills = page.locator('nav[aria-label="Tour chapters"] span.bg-accent');
  for (const t of await fills.evaluateAll((els) => els.map((e) => getComputedStyle(e).transform))) {
    expect(t === "none" || t.startsWith("matrix(1, 0, 0, 1,")).toBe(true);
  }
});
