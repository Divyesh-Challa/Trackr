import { expect, test } from "@playwright/test";
import { serviceGet, signIn, userIdFor } from "./helpers";

test("first-run setup by keyboard, then the welcome tour shows once", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const stamp = Date.now();
  const email = `onboard-start-${stamp}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true, tour: true });

  await expect(page.getByText("Step 1 of 3")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Resume", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).focus();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Alerts", level: 1 })).toBeVisible();
  await page.getByLabel("Roles you want").fill(`Backend${stamp}, Data`);
  await page.getByText("British Columbia").click();
  await page.getByRole("group", { name: "Fields" }).getByText("Data & ML").click();
  await page.getByLabel("Roles you want").press("Enter");

  await expect(page.getByRole("heading", { name: "How you found us", level: 1 })).toBeVisible();
  await page.getByLabel("Reddit or Discord").focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");

  // Welcome modal, then the six-stop tour.
  const welcome = page.getByRole("dialog", { name: "Welcome to Trackr" });
  await expect(welcome).toBeVisible();
  await expect(welcome).toContainText("Free plan");
  await welcome.getByRole("button", { name: "Show me around" }).click();
  const tour = page.getByRole("dialog", { name: "Find" });
  await expect(tour).toBeVisible();
  await expect(tour).toContainText("1 of 5");
  await tour.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Prep" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("dialog", { name: "Find" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const userId = await userIdFor(email);
  const [profile] = await serviceGet(`profiles?select=id,target_provinces,feed_defaults,toured_at&id=eq.${userId}`);
  expect(profile.toured_at).not.toBeNull();
  const [src] = await serviceGet(`signup_sources?select=heard_from&user_id=eq.${userId}`);
  expect(src.heard_from).toBe("community");
  expect(profile.target_provinces).toEqual(["BC"]);
  expect(profile.feed_defaults).toBe("province=BC&discipline=data_ml");

  // It doesn't come back.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Applications" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The feed opens on those choices, and "all=1" keeps it unfiltered.
  await page.goto("/discover");
  await expect(page).toHaveURL(/\/discover\?province=BC&discipline=data_ml$/);
  await page.goto("/discover?all=1");
  await expect(page).toHaveURL(/all=1/);
  const [app] = await serviceGet(`application_profiles?select=onboarded_at&user_id=eq.${profile.id}`);
  expect(app.onboarded_at).not.toBeNull();
});

test("setup runs on a phone and the heard-about-us step can be skipped", async ({ page }, info) => {
  test.skip(info.project.name === "desktop", "the phone pass");
  await signIn(page, `onboard-phone-${Date.now()}@test.local`, { stayOnOnboarding: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "How you found us", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Applications" })).toBeVisible();
});

test("application answers save contact, work authorization and preferences", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const stamp = Date.now();
  await signIn(page, `onboard-${stamp}@test.local`);
  await page.goto("/settings/answers");
  await page.getByRole("link", { name: "Edit application answers" }).click();

  await expect(page.getByRole("heading", { name: "Contact", level: 1 })).toBeVisible();
  await page.getByLabel("Full name").fill(`Ada ${stamp}`);
  await page.getByLabel("Phone").fill("780-555-0100");
  await page.getByLabel("LinkedIn").fill("linkedin.com/in/ada");
  await page.getByLabel("City", { exact: true }).fill("Edmonton");
  await page.getByLabel("City", { exact: true }).press("Enter"); // Enter continues, like every step

  await expect(page.getByRole("heading", { name: "Work authorization", level: 1 })).toBeVisible();
  const canada = page.getByRole("group", { name: "Canada" });
  await canada.getByRole("group", { name: "Legally allowed to work?" }).getByRole("button", { name: "Yes" }).click();
  await canada.getByRole("group", { name: "Need visa sponsorship?" }).getByRole("button", { name: "No" }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Logistics", level: 1 })).toBeVisible();
  await page.getByLabel("Earliest start").fill("May 2027");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Self-identification", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "How we help", level: 1 })).toBeVisible();
  await expect(page.getByLabel(/Honest/)).toBeChecked();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page).toHaveURL(/\/settings\/answers$/);

  const [profile] = await serviceGet(`profiles?select=id,linkedin_url&full_name=eq.Ada%20${stamp}`);
  expect(profile.linkedin_url).toBe("https://linkedin.com/in/ada");
  const [app] = await serviceGet(`application_profiles?select=*&user_id=eq.${profile.id}`);
  expect(app.city).toBe("Edmonton");
  expect(app.work_auth.Canada).toEqual({ authorized: true, needs_sponsorship: false });
  expect(app.earliest_start).toBe("May 2027");
  expect(app.tailoring).toBe("honest");
  expect(app.onboarded_at).not.toBeNull();
});
