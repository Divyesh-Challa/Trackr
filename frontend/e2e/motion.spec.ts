import { test, expect, type Page } from "@playwright/test";
import { signIn } from "./helpers";

// Keyframe animations still running, ignoring loading placeholders. Transitions are left out:
// the clicked tab's own hover and colour change are a response to the click, which is allowed.
const running = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "running" && a instanceof CSSAnimation)
      .map((a) => (a as CSSAnimation).animationName)
      .filter((n) => n !== "skeleton-sweep"),
  );

test("scrolling is native: a wheel moves the page at once", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "wheel input");
  await page.goto("/features");
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, 600);
  // Lenis eased a wheel over ~1.15s; native scroll lands within a frame or two.
  await page.waitForTimeout(80);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(590);
});

test("switching loop tabs plays no page animation", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "the stage tabs are tablet and up");
  await signIn(page, `motion-${Date.now()}@example.com`);
  const main = page.getByRole("navigation", { name: "Main" });
  await main.getByRole("link", { name: /^Apply/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ready to apply" })).toBeVisible();
  expect(await running(page)).toEqual([]);
});

test("with reduced motion, opening the palette only fades", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keyboard shortcut");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, `motion-rm-${Date.now()}@example.com`);
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
  const names = await page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName));
  expect(names.filter((n) => n && n !== "skeleton-sweep" && n !== "fade-in")).toEqual([]);
});
