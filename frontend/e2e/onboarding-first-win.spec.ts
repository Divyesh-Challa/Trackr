import { expect, test } from "@playwright/test";
import { serviceGet, servicePatch, signIn, userIdFor } from "./helpers";

const events = async (userId: string) =>
  (await serviceGet(`events?select=name,props&user_id=eq.${userId}&order=id`)) as { name: string; props: Record<string, unknown> }[];

// signIn pins the variant by reloading, so the first render's Resume event predates the pinned variant; count from the last Resume.
const stepsShown = (log: { name: string; props: Record<string, unknown> }[]) => {
  const steps = log.filter((e) => e.name === "onboarding_step");
  return steps.slice(steps.map((e) => e.props.step).lastIndexOf("Resume"));
};

// The e2e stack runs with AI off, so this is the degraded path: roles without scores and no Tailor step.
test("first-win onboarding: matches, save, alerts, trial card, then the heard-from prompt on Home", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `first-win-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true, tour: true, variant: "first_win" });
  const userId = await userIdFor(email);

  await expect(page.getByText("Step 1 of 4")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Resume", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Matches", level: 1 })).toBeVisible();
  const list = page.getByRole("list", { name: "Top matches" });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(list.getByText(/% match/)).toHaveCount(0); // no scores without a read resume
  await list.getByRole("button", { name: /to board$/ }).first().click();
  await expect(list.getByText("Saved")).toHaveCount(1);
  const [app] = await serviceGet(`applications?select=status&user_id=eq.${userId}`);
  expect(app.status).toBe("wishlist");
  await page.getByRole("button", { name: "Continue" }).click();

  // Tailor is skipped: the next step is Alerts.
  await expect(page.getByRole("heading", { name: "Alerts", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Trial card", level: 1 })).toBeVisible();
  await expect(page.getByText("$29 for a 4-month co-op term. An average Waterloo co-op term paid $17,500 in 2025/26.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Waterloo.s average co-op earnings/ })).toHaveAttribute("href", /uwaterloo\.ca/);

  // Start posts plan=term to checkout; the request is answered here so no Stripe call is made.
  const posted = page.waitForRequest((r) => r.url().endsWith("/api/billing/checkout") && r.method() === "POST");
  await page.route("**/api/billing/checkout", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "checkout stub" }));
  await page.getByRole("button", { name: "Start 7-day free trial" }).click();
  expect((await posted).postData()).toContain("plan=term");
  await page.unroute("**/api/billing/checkout");

  const log = await events(userId);
  expect(stepsShown(log).map((e) => e.props.step)).toEqual(["Resume", "Matches", "Alerts", "Trial card"]);
  expect(stepsShown(log)[0].props.variant).toBe("first_win");
  expect(log.find((e) => e.name === "onboarding_done")?.props.variant).toBe("first_win");
  expect(log.filter((e) => e.name === "first_save")).toHaveLength(1);
  expect(log.some((e) => e.name === "trial_card_step" && e.props.step === "start_trial")).toBe(true);

  // First-win completion stamps the tour as seen, so retiring the flag later can't show it.
  const [stamped] = await serviceGet(`profiles?select=toured_at&id=eq.${userId}`);
  expect(stamped.toured_at).not.toBeNull();

  // Clear the stamp so only tourDue()'s flag check can keep the tour away: flagged students skip it.
  await servicePatch(`profiles?id=eq.${userId}`, { toured_at: null });
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: "How did you hear about Trackr?" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Reddit or Discord" }).click();
  await expect(page.getByRole("heading", { name: "How did you hear about Trackr?" })).toHaveCount(0);
  const [src] = await serviceGet(`signup_sources?select=heard_from&user_id=eq.${userId}`);
  expect(src.heard_from).toBe("community");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How did you hear about Trackr?" })).toHaveCount(0);
});

test("skipping the heard-from prompt keeps it away on every device", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `first-win-heard-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true, variant: "first_win" });
  const userId = await userIdFor(email);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/board/); // leaving earlier would abort the saves that finish onboarding
  await page.goto("/home");
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect.poll(async () => (await serviceGet(`events?select=id&user_id=eq.${userId}&name=eq.heard_prompt_dismissed`)).length).toBe(1);
  // The dismissal lives on the account, not in a cookie: clearing cookies must not bring the prompt back.
  const [src] = await serviceGet(`signup_sources?select=heard_from&user_id=eq.${userId}`);
  expect(src?.heard_from ?? null).toBeNull();
  await page.context().clearCookies({ name: /^heard/ });
  await page.reload();
  await expect(page.getByRole("heading", { name: "How did you hear about Trackr?" })).toHaveCount(0);
});

test("first-win onboarding: Not now finishes and records the abandoned trial card", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `first-win-skip-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true, variant: "first_win" });
  const userId = await userIdFor(email);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Trial card", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/board/);
  const log = await events(userId);
  expect(log.some((e) => e.name === "trial_card_abandoned")).toBe(true);
  expect(log.some((e) => e.name === "onboarding_done")).toBe(true);
  expect(log.some((e) => e.name === "first_save")).toBe(false);
});

test("pricing shows the Waterloo value line under the Pro price for signed-out visitors", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByText("$29 for a 4-month co-op term. An average Waterloo co-op term paid $17,500 in 2025/26.")).toBeVisible();
});

test("unflagged students keep the three-step setup and the welcome tour", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `control-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true, tour: true, variant: "control" });
  await expect(page.getByText("Step 1 of 3")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "How you found us", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Welcome to Trackr" })).toBeVisible();
  const log = await events(await userIdFor(email));
  expect(stepsShown(log).map((e) => e.props.variant)).toEqual(["control", "control", "control"]);
  expect(log.find((e) => e.name === "onboarding_done")?.props.variant).toBe("control");
});
