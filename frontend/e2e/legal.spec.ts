import { expect, test } from "@playwright/test";

// Verifies /privacy and /terms render required Gemini paid-tier, Quebec Law 25, and backup retention disclosures without mobile overflow.
test("privacy policy discloses paid Gemini tier, Law 25 contact, backup retention, and updated date", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/privacy");
  expect(response?.status()).toBe(200);

  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  await expect(page.getByText("Last updated December 14, 2026")).toBeVisible();

  await expect(page.getByText(/Quebec['’]s Act respecting the protection of personal information in the private sector \(Law 25\)/)).toBeVisible();
  await expect(page.getByText(/Person in Charge of Personal Information:\s*Divyesh Challa/)).toBeVisible();

  const mailtoLinks = page.locator('article a[href="mailto:divyeshchallavgr@gmail.com"]');
  await expect(mailtoLinks.first()).toBeVisible();

  await expect(page.getByText(/Google \(Gemini API, paid tier\)/)).toBeVisible();
  await expect(page.getByText(/does not use your prompts or outputs to train or improve its models/)).toBeVisible();

  await expect(page.getByText(/Nightly encrypted database dumps are kept in private storage for 14 days/)).toBeVisible();
  await expect(page.getByText(/automatic database backups provided by Supabase are kept for up to 7 days/)).toBeVisible();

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
