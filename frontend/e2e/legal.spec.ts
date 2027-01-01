import { expect, test } from "@playwright/test";

test("privacy policy discloses paid Gemini tier, Law 25 contact, backup retention, and updated date", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/privacy");
  expect(response?.status()).toBe(200);

  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  await expect(page.getByText("Last updated December 29, 2026")).toBeVisible();

  await expect(page.getByText(/Quebec['’]s Act respecting the protection of personal information in the private sector \(Law 25\)/)).toBeVisible();
  const personInCharge = page.locator("article p", {
    hasText: /Person in Charge of Personal Information:\s*Divyesh Challa/,
  });
  await expect(personInCharge).toBeVisible();
  await expect(personInCharge.getByRole("link", { name: "divyeshchallavgr@gmail.com" })).toHaveAttribute(
    "href",
    "mailto:divyeshchallavgr@gmail.com",
  );

  await expect(page.getByText(/Google \(Gemini API, paid tier\)/)).toBeVisible();
  await expect(page.getByText(/does not use your prompts or outputs to train or improve its models/)).toBeVisible();

  await expect(page.getByText(/Nightly encrypted database dumps are kept for 14 days in private Cloudflare R2 storage/)).toBeVisible();
  await expect(page.getByText(/private R2 bucket/)).toBeVisible();
  await expect(page.getByText(/GitHub \(Actions\):/)).toBeVisible();

  // TRL-98: hosting and analytics moved from Vercel to Cloudflare, so the policy must name Cloudflare for both.
  const cloudflare = page.locator("article li", { hasText: /^Cloudflare:/ });
  await expect(cloudflare).toContainText("hosts Trackr");
  await expect(cloudflare).toContainText("cookieless, anonymous web analytics");
  await expect(cloudflare).toContainText("trial-ending reminder and the daily digest");
  await expect(page.locator("article")).not.toContainText("Vercel");

  // PostHog analytics: named as a processor, and the Cookies section says its analytics are cookieless.
  await expect(page.locator("article li", { hasText: /^PostHog/ })).toContainText("without cookies or browser storage");
  await expect(page.getByText(/analytics, from Cloudflare and PostHog, are cookieless/)).toBeVisible();

  await expect(page.getByRole("link", { name: "Office of the Privacy Commissioner of Canada" })).toHaveAttribute(
    "href",
    "https://www.priv.gc.ca/",
  );
  await expect(page.getByRole("link", { name: /Commission d.accès à l.information du Québec/ })).toHaveAttribute(
    "href",
    "https://www.cai.gouv.qc.ca/",
  );

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(pageErrors).toEqual([]);
});

test("terms of service renders cleanly without horizontal overflow", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/terms");
  expect(response?.status()).toBe(200);

  await expect(page.getByRole("heading", { level: 1, name: "Terms of service" })).toBeVisible();
  await expect(page.locator('article a[href="mailto:divyeshchallavgr@gmail.com"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(pageErrors).toEqual([]);
});
