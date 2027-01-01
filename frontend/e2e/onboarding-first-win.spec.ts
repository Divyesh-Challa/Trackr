import { expect, test } from "@playwright/test";
import { serviceGet, signIn, userIdFor } from "./helpers";

const events = async (userId: string) =>
  (await serviceGet(`events?select=name,props&user_id=eq.${userId}&order=id`)) as { name: string; props: Record<string, unknown> }[];

// The e2e stack runs with AI off, so this is the degraded path: roles without scores and no Tailor step.
test("setup ends on the trial card: Start posts plan=term and the funnel events carry the resume_first variant", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `first-win-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true });
  const userId = await userIdFor(email);
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Skip", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Your top matches", level: 1 })).toBeVisible();
  const list = page.getByRole("list", { name: "Top matches" });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await list.getByRole("button", { name: /to board$/ }).first().click();
  await expect(list.getByText("Saved")).toHaveCount(1);
  const [app] = await serviceGet(`applications?select=status&user_id=eq.${userId}`);
  expect(app.status).toBe("wishlist");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Try Pro free", level: 1 })).toBeVisible();
  await expect(page.getByText("$29 for a 4-month co-op term. An average Waterloo co-op term paid $17,500 in 2025/26.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Waterloo.s average co-op earnings/ })).toHaveAttribute("href", /uwaterloo\.ca/);

  // Start posts plan=term to checkout; the request is answered here so no Stripe call is made.
  const posted = page.waitForRequest((r) => r.url().endsWith("/api/billing/checkout") && r.method() === "POST");
  await page.route("**/api/billing/checkout", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "checkout stub" }));
  await page.getByRole("button", { name: "Start 7-day free trial" }).click();
  expect((await posted).postData()).toContain("plan=term");
  await page.unroute("**/api/billing/checkout");

  const log = await events(userId);
  expect(log.filter((e) => e.name === "onboarding_step").at(-1)?.props).toEqual({ step: "Trial card", variant: "resume_first" });
  // Leaving through checkout records what setup gave the student too: the one role saved above, and the morning email
  // on, because a new profile starts opted in (profiles.digest_opt_in defaults to true) and the box on Matches was left as it was.
  expect(log.find((e) => e.name === "onboarding_done")?.props).toEqual({ variant: "resume_first", roles_saved: 1, tailored: false, resume: false, digest: true });
  expect(log.filter((e) => e.name === "first_save")).toHaveLength(1);
  expect(log.some((e) => e.name === "trial_card_step" && e.props.step === "viewed")).toBe(true);
  expect(log.some((e) => e.name === "trial_card_step" && e.props.step === "start_trial")).toBe(true);

  // Finishing stamps the welcome tour as seen, and Home no longer asks how they heard: setup already did.
  const [stamped] = await serviceGet(`profiles?select=toured_at&id=eq.${userId}`);
  expect(stamped.toured_at).not.toBeNull();
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How did you hear about Trackr?" })).toHaveCount(0);
});

test("Not now finishes setup and records the abandoned trial card", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `first-win-skip-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true });
  const userId = await userIdFor(email);
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Try Pro free", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/board/);
  const log = await events(userId);
  expect(log.some((e) => e.name === "trial_card_abandoned")).toBe(true);
  expect(log.some((e) => e.name === "onboarding_done")).toBe(true);
  expect(log.some((e) => e.name === "first_save")).toBe(false);
});

test("Skip setup for now on the first step leaves setup finished and goes to the app", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `first-win-leave-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true });
  await page.getByRole("button", { name: "Skip setup for now" }).click();
  await expect(page.getByRole("heading", { name: "Applications" })).toBeVisible();
  const [app] = await serviceGet(`application_profiles?select=onboarded_at&user_id=eq.${await userIdFor(email)}`);
  expect(app.onboarded_at).not.toBeNull();
});

test("pricing shows the Waterloo value line under the Pro price for signed-out visitors", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByText("$29 for a 4-month co-op term. An average Waterloo co-op term paid $17,500 in 2025/26.")).toBeVisible();
});
