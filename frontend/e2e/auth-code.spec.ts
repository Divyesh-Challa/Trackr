import { test, expect } from "@playwright/test";
import { mailCount, readCode, requestCode, serviceGet, userIdFor } from "./helpers";

// Intent (TRL-94 sign-in part): the email field sends a 6-digit code; six boxes accept a paste; resend waits 30 seconds;
// a code sign-in never visits /auth/callback yet still records the signup source and claims the invite.
test("a new student signs up with an emailed code pasted into six boxes", async ({ page, context }) => {
  const email = `code-${Date.now()}-${test.info().project.name}@example.com`;
  await context.addCookies([{ name: "trackr_src", value: "s=linkedin&m=social&c=fall&r=linkedin.com&p=%2Fguide", url: "http://localhost:3000" }]);
  await page.goto("/signup?next=/board");
  const code = await requestCode(page, email);

  // Resend is locked for 30 seconds after a send.
  await expect(page.getByRole("button", { name: /Resend code in \d+s/ })).toBeDisabled();

  // A wrong code is refused and the boxes stay.
  const wrong = code === "000000" ? "111111" : "000000";
  await page.getByLabel("Digit 1").focus();
  await page.evaluate((v) => {
    const dt = new DataTransfer();
    dt.setData("text", v);
    document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, wrong);
  await expect(page.locator("p[role=alert]")).toContainText("That code didn't work");
  await expect(page).toHaveURL(/\/signup/);

  // The right code, pasted whole into the first box with a space in it, fills all six and signs in.
  await page.getByLabel("Digit 1").focus();
  await page.evaluate((v) => {
    const dt = new DataTransfer();
    dt.setData("text", v);
    document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, `${code.slice(0, 3)} ${code.slice(3)}`);
  await expect(page).toHaveURL(/\/onboarding/);

  const id = await userIdFor(email);
  const sources = await serviceGet(`signup_sources?user_id=eq.${id}&select=source,medium,campaign,referrer,landing`);
  expect(sources).toEqual([{ source: "linkedin", medium: "social", campaign: "fall", referrer: "linkedin.com", landing: "/guide" }]);
});

test("an existing account signs in at /login with a code and lands on next", async ({ page, context }) => {
  const email = `again-${Date.now()}-${test.info().project.name}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  const before = await mailCount(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Digit 1").fill(await readCode(email, before));
  await expect(page).toHaveURL(/\/onboarding/);
  await page.request.post("/auth/signout");
  await context.clearCookies();

  await page.goto("/login?next=/discover");
  const code = await requestCode(page, email);
  await page.getByLabel("Digit 1").fill(code);
  // Setup was not finished, so the first-sign-in rule still applies and keeps next.
  await expect(page).toHaveURL(/\/onboarding\?next=%2Fdiscover/);
});

test("Resend sends a new code after the 30 second wait", async ({ page }) => {
  await page.clock.install();
  const email = `resend-${Date.now()}-${test.info().project.name}@example.com`;
  await page.goto("/login");
  await requestCode(page, email);
  const before = await mailCount(email);
  await page.clock.runFor(30_000);
  await page.getByRole("button", { name: "Resend code" }).click();
  await readCode(email, before);
});
