import { test, expect } from "@playwright/test";

// Intent (TRL-94 sign-in part): one screen serves /signup and /login, and Get started free opens /signup.
test("/signup says Create your account with Google, GitHub and an email field", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await expect(page.getByText("Free. Setup takes about 2 minutes.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with GitHub" })).toBeVisible();
  // With no Google client id configured, Google falls back to the redirect button.
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByRole("button", { name: "Email me a code" })).toBeVisible();
});

test("/login says Welcome back and links to /signup, which links back", async ({ page }) => {
  await page.goto("/login?next=/board");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.getByRole("link", { name: "Create your account" }).click();
  await expect(page).toHaveURL(/\/signup\?next=%2Fboard/);
  await page.getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fboard/);
});

test("Get started free on the landing opens /signup", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Get started free" }).first().click();
  await expect(page).toHaveURL(/\/signup/);
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
});
