import { expect, test } from "@playwright/test";
import { requestCode, serviceGet, servicePost, signIn, userIdFor } from "./helpers";

const results = (page: import("@playwright/test").Page) => page.getByRole("list", { name: "Job results" });

test("sort, filter menus and eligibility flags", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await page.goto("/discover?all=1");
  await expect(page.getByText("Live", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Recommended" }).click();
  await page.getByRole("button", { name: /^Most recent/ }).click();
  await expect(page).toHaveURL(/sort=recent/);

  await page.getByRole("button", { name: "Location" }).click();
  await page.getByRole("button", { name: "Ontario", exact: true }).click();
  await expect(page).toHaveURL(/province=ON/);
  await expect(results(page)).not.toContainText("Fixture Cloud");
  const flagged = results(page).getByRole("button", { name: /Fixture Defence/ });
  await expect(flagged.getByText("Citizens / PR only")).toBeVisible();
  await expect(flagged.getByText("GPA 3.0+")).toBeVisible();

  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(results(page)).toContainText("Fixture Cloud");
});

test("phones get one Filters sheet instead of rows of menus", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "phone layout only");
  await page.goto("/discover?all=1");
  await expect(page.getByRole("button", { name: "Location" })).toBeHidden();

  await page.getByRole("button", { name: "Filters" }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await sheet.getByRole("button", { name: "Ontario", exact: true }).click();
  await expect(page).toHaveURL(/province=ON/);
  await sheet.getByRole("button", { name: /^Show \d/ }).click();
  await expect(sheet).toBeHidden();
  await expect(results(page)).not.toContainText("Fixture Cloud");
  await expect(page.getByRole("button", { name: /^Filters/ })).toContainText("1");
});

test("hide with undo, restore from Hidden, and report a listing", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await signIn(page, `e2e-discover-${Date.now()}@test.local`);
  await page.goto("/discover");

  const label = "Fixture Games";
  const hide = results(page).getByRole("button", { name: /^Hide Gameplay Programmer Co-op at Fixture Games/ });
  await hide.click();
  await expect(results(page)).not.toContainText(label);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(results(page)).toContainText(label);

  await hide.click();
  await expect(results(page)).not.toContainText(label);
  await page.reload();
  await expect(results(page)).not.toContainText(label);
  await page.getByRole("group", { name: "Which listings" }).getByRole("button", { name: "Hidden" }).click();
  await expect(results(page)).toContainText(label);
  // Wait for the delete to land, or the Feed tab can refetch before the job is unhidden.
  const restored = page.waitForResponse((r) => r.url().includes("/job_hides") && r.request().method() === "DELETE");
  await results(page).getByRole("button", { name: /^Restore Gameplay Programmer Co-op/ }).click();
  await restored;
  await expect(results(page)).not.toContainText(label);
  await page.getByRole("group", { name: "Which listings" }).getByRole("button", { name: "For you" }).click();
  await expect(results(page)).toContainText(label);

  await results(page).getByText("Gameplay Programmer Co-op").click();
  await page.getByRole("button", { name: "Report a problem" }).click();
  const dialog = page.getByRole("dialog", { name: "Report this listing" });
  await dialog.getByLabel("The posting is closed or expired").check();
  await dialog.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Thanks, we'll take a look at this listing.")).toBeVisible();
  const rows = await serviceGet("job_reports?select=reason,jobs(company_name)&order=created_at.desc&limit=1");
  expect(rows[0]).toMatchObject({ reason: "expired", jobs: { company_name: label } });
});

test("a free account at 50 active applications gets a clear message, not a database error", async ({ page }, info) => {
  const email = `limit-${info.project.name}-${Date.now()}@example.com`;
  await signIn(page, email);
  const userId = await userIdFor(email);
  await servicePost(
    "applications",
    Array.from({ length: 50 }, (_, i) => ({ user_id: userId, company_name: `Filler ${i}`, role_title: "Intern", status: "wishlist" }))
  );

  await page.goto("/discover");
  await page.getByRole("list", { name: "Job results" }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Save to wishlist" }).click();
  const alert = page.getByRole("alert").filter({ hasText: "The free plan tracks up to 50 active applications" });
  await expect(alert).toBeVisible();
  await expect(alert).not.toContainText("free_plan_limit");
  await expect(alert.getByRole("link", { name: "see Pro" })).toHaveAttribute("href", "/pricing");
});

test("job page says how fast Trackr found a company-board posting", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const stamp = Date.now();
  // Inactive so it never shows up in other tests' feeds; the job page still renders closed postings.
  const [job] = await servicePost("jobs", {
    source: "greenhouse", source_id: `speed-${stamp}`, company_name: "Fixture Speed", title: `Speed Intern ${stamp}`,
    job_url: `https://boards.greenhouse.io/fixturespeed/jobs/${stamp}`, job_url_canonical: `greenhouse:speed-${stamp}`,
    posted_at: new Date(Date.now() - 12 * 60_000 - 30_000).toISOString(), is_active: false,
  });
  await page.goto(`/discover/${job.id}`);
  await expect(page.getByText("Found by Trackr")).toBeVisible();
  await expect(page.getByText("12 min after it went live")).toBeVisible();
});

test("filter by stated pay and hide citizen-only roles", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await page.goto("/discover?all=1");
  await page.getByRole("button", { name: "Pay & eligibility" }).click();
  await page.getByRole("button", { name: "$25+/hr" }).click();
  await expect(page).toHaveURL(/pay=25/);
  await expect(results(page)).toContainText("Fixture Robotics"); // states $28–34/hr
  await expect(results(page)).not.toContainText("Fixture Labs"); // states no pay

  await page.goto("/discover?eligible=1");
  await expect(results(page)).toContainText("Fixture Cloud");
  await expect(results(page)).not.toContainText("Fixture Defence"); // citizens / PR only
});

// TRL-98: a visitor's default feed leads with Software and Data & ML instead of whatever ranks first overall.
test("visitors open on Software and Data & ML with an All fields chip; all=1 shows every field", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await page.goto("/discover");
  await expect(page.getByText("Live", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove filter Software" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove filter Data & ML" })).toBeVisible();
  await expect(results(page)).toContainText("Fixture Cloud"); // software
  await expect(results(page)).not.toContainText("Fixture Defence"); // hardware

  await page.getByRole("link", { name: "All fields" }).click();
  await expect(page).toHaveURL(/\/discover\?all=1$/);
  await expect(results(page)).toContainText("Fixture Defence");
  await expect(page.getByRole("link", { name: "All fields" })).toHaveCount(0);

  // Landing's Browse button lands on the same tech-first view.
  await page.goto("/");
  await page.getByRole("link", { name: /^Browse/ }).first().click();
  await expect(page.getByRole("button", { name: "Remove filter Software" })).toBeVisible();
});

// TRL-98: the role a visitor tried to save with "Sign in to track this" is on their board once sign-in and setup end.
test("Sign in to track this saves the role after sign-in and setup", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const stamp = Date.now();
  const [job] = await servicePost("jobs", {
    source: "greenhouse", source_id: `resume-track-${stamp}`, company_name: "Fixture Resume Track", title: `Resume Track Intern ${stamp}`,
    job_url: `https://boards.greenhouse.io/fixtureresumetrack/jobs/${stamp}`, job_url_canonical: `greenhouse:resume-track-${stamp}`,
    posted_at: new Date().toISOString(), is_active: false,
  });
  const email = `track-after-setup-${stamp}@test.local`;
  await page.goto("/discover");
  await page.goto(`/discover/${job.id}`);
  await page.getByRole("link", { name: "Sign in to track this" }).first().click();
  await expect(page).toHaveURL(/\/signup/);
  const code = await requestCode(page, email);
  await page.getByLabel("Digit 1").fill(code);
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByRole("button", { name: "Skip setup for now" }).click();

  await expect(page).toHaveURL(new RegExp(`/discover/${job.id}$`));
  await expect(page.getByText("In your tracker")).toBeVisible();
  const userId = await userIdFor(email);
  const rows = (await serviceGet(`applications?select=status,company_name&user_id=eq.${userId}`)) as { status: string; company_name: string }[];
  expect(rows).toEqual([{ status: "wishlist", company_name: "Fixture Resume Track" }]);
});
