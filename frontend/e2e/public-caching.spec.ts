import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const results = (page: import("@playwright/test").Page) => page.getByRole("list", { name: "Job results" });

test("excluded public feeds and endpoints respond 200 without setting session cookies", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");

  for (const path of ["/sitemap.xml", "/robots.txt", "/blog/feed.xml"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()["set-cookie"], path).toBeUndefined();
  }

  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/discover/");
  expect(sitemap).toContain("/companies/");
});

test("anonymous discover and job detail serve cached public data without sb-* cookies", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");

  await page.goto("/discover?province=BC,ON");
  await expect(page.getByText("Live", { exact: true })).toBeVisible();
  const listA = await results(page).innerText();
  expect(listA).toContain("Fixture Robotics");

  // Equivalent filter order maps to the same public view.
  await page.goto("/discover?province=ON,BC");
  await expect(results(page)).toHaveText(listA, { useInnerText: true });

  // Anonymous browsing never sets a Supabase auth cookie.
  const sbCookies = (await context.cookies()).filter((c) => c.name.startsWith("sb-"));
  expect(sbCookies).toEqual([]);

  // Open a job detail page anonymously and verify job + company snapshot render without sb-* cookies.
  await page.goto("/discover");
  await page.locator('a[href^="/discover/"]').first().click();
  await expect(page).toHaveURL(/\/discover\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "All jobs" })).toBeVisible();

  const sbCookiesAfterDetail = (await context.cookies()).filter((c) => c.name.startsWith("sb-"));
  expect(sbCookiesAfterDetail).toEqual([]);
});

test("signed-in discover remains uncached and reflects live tracking immediately", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");

  // Protected route still redirects anonymous visitors to /login.
  await page.goto("/board");
  await expect(page).toHaveURL(/\/login\?next=%2Fboard/);

  await signIn(page, `e2e-public-cache-${Date.now()}@test.local`);

  // Signed-in visitor on / is still redirected to /home by middleware.
  await page.goto("/");
  await expect(page).toHaveURL(/\/home$/);

  await page.goto("/discover?all=1");
  const row = results(page).getByRole("listitem").filter({ hasText: "Fixture Games" });
  const saved = page.waitForResponse((r) => r.url().includes("/applications") && r.request().method() === "POST");
  await row.getByRole("button", { name: /^Track Gameplay Programmer Co-op at Fixture Games/ }).click();
  await saved;

  // Reloading /discover immediately shows the tracked state (not stale anonymous cache).
  await page.reload();
  await expect(results(page).getByRole("listitem").filter({ hasText: "Fixture Games" }).getByText("Tracked")).toBeVisible();
});
