import { test, expect } from "@playwright/test";

test("features page lists every stage and the footer links both pages", async ({ page }) => {
  await page.goto("/features");
  for (const s of ["Find", "Prep", "Apply", "Track"]) await expect(page.getByRole("heading", { name: s, level: 2, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Interview practice" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Autofill extension" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What each plan includes" })).toBeVisible();
  const footer = page.locator("footer");
  await expect(footer.getByRole("link", { name: "Features" })).toBeVisible();
  await expect(footer.getByRole("link", { name: "Autofill extension" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("extension page names the boards and says you press Submit", async ({ page }) => {
  await page.goto("/extension");
  for (const b of ["Greenhouse", "Lever", "Ashby", "Workday"]) await expect(page.getByText(b, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/press Submit/).first()).toBeVisible();
  const store = "https://chromewebstore.google.com/detail/trackr-autofill/nligknjmdapclobboolchjhgcomhedjc";
  for (const name of ["Get it on the Chrome Web Store", "Install the extension"]) {
    const link = page.getByRole("link", { name });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", store);
    await expect(link).toHaveAttribute("target", "_blank");
  }
  await expect(page.getByText("Coming to the Chrome Web Store")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
