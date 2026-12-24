import { expect, test } from "@playwright/test";

test("the blog lists guides, a guide has a working table of contents, and the RSS feed is served", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await page.goto("/blog");
  await expect(page.getByRole("heading", { name: "Blog", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: /Resume bullets recruiters actually read/ }).click();
  await expect(page).toHaveURL(/\/blog\/resume-bullets$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Resume bullets recruiters actually read");

  const toc = page.getByRole("navigation", { name: "On this page" });
  await toc.getByRole("link", { name: "Tailoring without stretching" }).click();
  await expect(page).toHaveURL(/#tailoring-without-stretching$/);
  await expect(toc.getByRole("link", { name: "Tailoring without stretching" })).toHaveAttribute("aria-current", "location");
  await expect(page.getByRole("region", { name: "Read next" }).getByRole("link")).toHaveCount(3);

  expect((await page.goto("/blog/no-such-guide"))?.status()).toBe(404);
  const rss = await request.get("/blog/feed.xml");
  expect(rss.headers()["content-type"]).toContain("application/rss+xml");
  expect(await rss.text()).toContain("<title>Resume bullets recruiters actually read</title>");
});

test("monthly reports are listed on the blog and open as their own page", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await page.goto("/blog");
  await page.getByRole("region", { name: "Monthly reports" }).getByRole("link", { name: /November 2026/ }).click();
  await expect(page).toHaveURL(/\/blog\/reports\/2026-11$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Canadian tech internship hiring: November 2026");
  // November 2026 was recounted after the Software tagging fix, so its page says so instead of claiming it was frozen.
  await expect(page.getByText("November was recounted on Dec 23 after a Software tagging fix.")).toBeVisible();
  await expect(page.getByText("were frozen when the month ended")).toHaveCount(0);
  expect((await page.goto("/blog/reports/2026-13"))?.status()).toBe(404);
});

test("report pages lead with the month's total, the blog leads with the latest report, and phones don't scroll sideways", async ({ page }, info) => {
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await page.goto("/blog");
  const latest = page.getByRole("link", { name: /^Latest report: / });
  await expect(latest).toBeVisible();
  await expect(latest).toContainText(/\d/);
  expect(await noOverflow()).toBe(true);

  await page.goto("/blog/reports/2026-11");
  const hero = page.getByRole("region", { name: "The month in one number" });
  await expect(hero).toBeVisible();
  await expect(hero).toContainText(/\d/);
  expect(await noOverflow()).toBe(true);
  if (info.project.name === "desktop") expect((await hero.boundingBox())!.height).toBeGreaterThan(400);
});
