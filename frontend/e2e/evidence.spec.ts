import { expect, test, type Page } from "@playwright/test";
import { serviceGet, servicePost, signIn, userIdFor } from "./helpers";

/**
 * Screenshot evidence for UI pull requests. Not part of the normal e2e run: the `evidence` and
 * `visual` projects in playwright.config.ts only exist when EVIDENCE=1.
 *  - evidence: 10 pages x 2 widths x light/dark, written to test-results/evidence/<page>-<width>-<theme>.png
 *  - visual: the same pages at 1280 light compared with baselines in e2e/__screenshots__ (made in CI)
 */

type Theme = "light" | "dark";
type Variant = { width: number; height: number; theme: Theme };
const VARIANTS: Variant[] = [
  { width: 390, height: 844, theme: "light" },
  { width: 390, height: 844, theme: "dark" },
  { width: 1280, height: 800, theme: "light" },
  { width: 1280, height: 800, theme: "dark" },
];
const BASELINE: Variant = { width: 1280, height: 800, theme: "light" };

type Ctx = { jobId: string; appId: string };
type Shot = { name: string; path: (c: Ctx) => string; signedIn: boolean };
// Landing goes first: signed-in visitors are redirected away from "/".
const SHOTS: Shot[] = [
  { name: "landing", path: () => "/", signedIn: false },
  { name: "pricing", path: () => "/pricing", signedIn: false },
  { name: "discover", path: () => "/discover", signedIn: true },
  { name: "job", path: (c) => `/discover/${c.jobId}`, signedIn: true },
  { name: "home", path: () => "/home", signedIn: true },
  { name: "board", path: () => "/board", signedIn: true },
  { name: "board-drawer", path: (c) => `/board?open=${c.appId}`, signedIn: true },
  { name: "apply", path: () => "/apply", signedIn: true },
  { name: "resume", path: () => "/resume", signedIn: true },
  { name: "settings-account", path: () => "/settings/account", signedIn: true },
];
const NO_CTX: Ctx = { jobId: "", appId: "" };

/** Anything that changes with the clock: relative times, "Seen N min after", "Checked Xh ago". */
const timeMasks = (page: Page) => [
  page.locator("time"),
  page.getByText(/\bago\b|\bSeen \d+|\bChecked \d+|\bjust now\b/i),
  page.locator("[data-evidence-mask]"),
];

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
}

async function setVariant(page: Page, v: Variant) {
  await page.setViewportSize({ width: v.width, height: v.height });
  // Reduced motion also makes the landing walkthrough render its static finished frames.
  await page.emulateMedia({ colorScheme: v.theme, reducedMotion: "reduce" });
}

async function seed(page: Page): Promise<Ctx> {
  const email = `evidence-${Date.now()}@test.local`;
  await signIn(page, email);
  const uid = await userIdFor(email);
  const [job] = (await serviceGet("jobs?select=id&job_url_canonical=eq.careers.example.com/jobs/3")) as { id: string }[];
  const [app] = (await servicePost("applications", {
    user_id: uid,
    company_name: "Evidence Co",
    role_title: "Evidence Backend Intern",
    status: "applied",
    applied_at: "2026-11-20",
    location: "Toronto, ON",
  })) as { id: string }[];
  return { jobId: job.id, appId: app.id };
}

async function visit(page: Page, shot: Shot, ctx: Ctx) {
  await page.goto(shot.path(ctx));
  await settle(page);
}

test("evidence screenshots", async ({ page }, info) => {
  test.skip(info.project.name !== "evidence");
  test.setTimeout(480_000);
  const out = (shot: Shot, v: Variant) => `test-results/evidence/${shot.name}-${v.width}-${v.theme}.png`;

  for (const v of VARIANTS) {
    await setVariant(page, v);
    for (const shot of SHOTS.filter((s) => !s.signedIn)) {
      await visit(page, shot, NO_CTX);
      await page.screenshot({ path: out(shot, v), mask: timeMasks(page), animations: "disabled" });
    }
  }

  const ctx = await seed(page);
  for (const v of VARIANTS) {
    await setVariant(page, v);
    for (const shot of SHOTS.filter((s) => s.signedIn)) {
      await visit(page, shot, ctx);
      await page.screenshot({ path: out(shot, v), mask: timeMasks(page), animations: "disabled" });
    }
  }
});

test("visual baselines", async ({ page }, info) => {
  test.skip(info.project.name !== "visual");
  test.setTimeout(240_000);
  await setVariant(page, BASELINE);
  const options = { maxDiffPixelRatio: 0.01, animations: "disabled" as const };

  for (const shot of SHOTS.filter((s) => !s.signedIn)) {
    await visit(page, shot, NO_CTX);
    await expect(page).toHaveScreenshot(`${shot.name}.png`, { ...options, mask: timeMasks(page) });
  }
  const ctx = await seed(page);
  for (const shot of SHOTS.filter((s) => s.signedIn)) {
    await visit(page, shot, ctx);
    await expect(page).toHaveScreenshot(`${shot.name}.png`, { ...options, mask: timeMasks(page) });
  }
});
