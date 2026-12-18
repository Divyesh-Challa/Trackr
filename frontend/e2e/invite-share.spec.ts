import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { serviceGet, servicePost, signIn, userIdFor } from "./helpers";

async function moveViaDrawer(page: Page, role: string, to: string) {
  await page.getByRole("button", { name: new RegExp(`^${role} at`) }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Status" }).click();
  await page.getByRole("option", { name: to }).click();
  await page.keyboard.press("Escape");
}

type Ev = { name: string; props: Record<string, unknown> };
// Sign-up and onboarding log their own events; these tests only own the invite and share ones.
const events = async (userId: string) =>
  ((await serviceGet(`events?user_id=eq.${userId}&select=name,props&order=id`)) as Ev[]).filter((e) => /^(invite|share)_/.test(e.name));
const prompt = (page: Page) => page.getByRole("complementary", { name: "Invite a friend" });

test.describe("invite and share prompts", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "desktop", "moves go through the desktop drawer; one pass is enough");
  });

  test("moving to Offer shows the invite link once, copies it, and makes opt-in share images", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    // Chrome on a Mac can open a native share sheet; this run checks the download fallback.
    await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
    const email = `e2e-invite-${Date.now()}@test.local`;
    await signIn(page, email);
    const userId = await userIdFor(email);
    await servicePost("applications", { user_id: userId, company_name: "Shopify", role_title: "Offer Intern", status: "interviewing" });
    await page.reload();

    await moveViaDrawer(page, "Offer Intern", "Offer");
    await expect(page.getByText("Moved to Offer")).toBeVisible();
    await expect(prompt(page)).toBeVisible();
    const link = await prompt(page).getByLabel("Your invite link").inputValue();
    expect(link).toMatch(/\/\?ref=[a-z0-9]{8}$/);

    await prompt(page).getByRole("button", { name: "Copy link" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

    // Everything the browser sends while making images: only the event log, never the image or the company.
    const sent: { method: string; url: string; body: string }[] = [];
    page.on("request", (r) => {
      if (!["GET", "HEAD", "OPTIONS"].includes(r.method())) sent.push({ method: r.method(), url: r.url(), body: r.postData() ?? "" });
    });
    await prompt(page).getByRole("button", { name: "Make an offer image" }).click();
    const company = prompt(page).getByRole("checkbox", { name: /Include Shopify/ });
    await expect(company).not.toBeChecked();

    const [plain] = await Promise.all([page.waitForEvent("download"), prompt(page).getByRole("button", { name: "Share offer image" }).click()]);
    expect(plain.suggestedFilename()).toBe("trackr-offer.png");
    expect(readFileSync((await plain.path())!).subarray(1, 4).toString()).toBe("PNG");

    await company.check();
    const [named] = await Promise.all([page.waitForEvent("download"), prompt(page).getByRole("button", { name: "Share offer image" }).click()]);
    // Ticking the company changes the picture, so the two files differ.
    expect(readFileSync((await named.path())!).equals(readFileSync((await plain.path())!))).toBe(false);

    await expect.poll(async () => (await events(userId)).filter((e) => e.name === "share_created").map((e) => e.props)).toEqual([
      { kind: "offer", method: "download", company_included: false },
      { kind: "offer", method: "download", company_included: true },
    ]);
    expect((await events(userId)).map((e) => e.name)).toEqual(["invite_shown", "invite_copied", "share_created", "share_created"]);
    expect((await events(userId))[0].props).toEqual({ where: "offer" });
    for (const req of sent) {
      expect(req.url).toContain("/rest/v1/events");
      expect(req.body).not.toContain("Shopify");
      expect(req.body).not.toContain("PNG");
    }

    // Dismissed, moved away and back: the same offer does not ask again.
    await prompt(page).getByRole("button", { name: "Dismiss" }).click();
    await moveViaDrawer(page, "Offer Intern", "Interviewing");
    await moveViaDrawer(page, "Offer Intern", "Offer");
    await expect(page.getByText("Moved to Offer").last()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(prompt(page)).toHaveCount(0);
  });

  test("the first Applied shows the prompt, the second does not; checkout return shows it once", async ({ page }) => {
    const email = `e2e-invite2-${Date.now()}@test.local`;
    await signIn(page, email);
    const userId = await userIdFor(email);
    await servicePost("applications", [
      { user_id: userId, company_name: "Acme", role_title: "First Role", status: "wishlist" },
      { user_id: userId, company_name: "Beta", role_title: "Second Role", status: "wishlist" },
    ]);
    await page.reload();

    await moveViaDrawer(page, "First Role", "Applied");
    await expect(prompt(page)).toBeVisible();
    await prompt(page).getByRole("button", { name: "Dismiss" }).click();
    await moveViaDrawer(page, "Second Role", "Applied");
    await expect(page.getByText("Moved to Applied").last()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(prompt(page)).toHaveCount(0);

    await page.goto("/home");
    await expect(page.getByRole("heading", { name: /Welcome back/ })).toBeVisible();
    await expect(prompt(page)).toHaveCount(0);
    await page.goto("/home?upgraded=1");
    await expect(prompt(page)).toBeVisible();
    await expect(prompt(page)).toContainText("You're on Pro");
    await prompt(page).getByRole("button", { name: "Dismiss" }).click();
    await page.goto("/home?upgraded=1");
    await expect(page.getByRole("heading", { name: /Welcome back/ })).toBeVisible();
    await expect(prompt(page)).toHaveCount(0);
    expect((await events(userId)).filter((e) => e.name === "invite_shown").map((e) => e.props)).toEqual([{ where: "first_applied" }, { where: "upgraded" }]);
  });

  test("moving an application back to Applied is not a first application", async ({ page }) => {
    const email = `e2e-invite4-${Date.now()}@test.local`;
    await signIn(page, email);
    await servicePost("applications", { user_id: await userIdFor(email), company_name: "Acme", role_title: "Back Role", status: "interviewing" });
    await page.reload();
    await moveViaDrawer(page, "Back Role", "Applied");
    await expect(page.getByText("Moved to Applied")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(prompt(page)).toHaveCount(0);
  });

  test("where the browser can share files, the season image goes to navigator.share, never to a download; a cancelled share saves nothing", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { shared: { name: string; type: string; text: string }[]; cancel: boolean };
      w.shared = [];
      w.cancel = false;
      Object.defineProperty(navigator, "canShare", { value: () => true });
      Object.defineProperty(navigator, "share", {
        value: async (data: { files: File[]; text: string }) => {
          if (w.cancel) throw new DOMException("cancelled", "AbortError");
          w.shared.push({ name: data.files[0].name, type: data.files[0].type, text: data.text });
        },
      });
    });
    const email = `e2e-invite3-${Date.now()}@test.local`;
    await signIn(page, email);
    const userId = await userIdFor(email);
    await servicePost("applications", { user_id: userId, company_name: "Acme", role_title: "Share Role", status: "wishlist" });
    await page.reload();
    let downloads = 0;
    page.on("download", () => downloads++);

    // The board's More actions menu always reaches the season card.
    await moveViaDrawer(page, "Share Role", "Applied");
    await prompt(page).getByRole("button", { name: "Dismiss" }).click();
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Share my season" }).click();
    await expect(prompt(page)).toBeVisible();
    await prompt(page).getByRole("button", { name: "Share my season" }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared.length)).toBe(1);
    const [shared] = await page.evaluate(() => (window as unknown as { shared: { name: string; type: string; text: string }[] }).shared);
    expect(shared.name).toBe("trackr-season.png");
    expect(shared.type).toBe("image/png");
    expect(shared.text).toMatch(/^Join me on Trackr: .*\/\?ref=[a-z0-9]{8}$/);
    await expect.poll(async () => (await events(userId)).filter((e) => e.name === "share_created").map((e) => e.props)).toEqual([
      { kind: "season", method: "share", company_included: false },
    ]);

    await page.evaluate(() => ((window as unknown as { cancel: boolean }).cancel = true));
    await prompt(page).getByRole("button", { name: "Share my season" }).click();
    await expect(prompt(page).getByRole("button", { name: "Share my season" })).toBeEnabled();
    expect(downloads).toBe(0);
    expect((await events(userId)).filter((e) => e.name === "share_created")).toHaveLength(1);
    expect((await events(userId)).find((e) => e.name === "invite_shown" && e.props.where === "more_menu")).toBeDefined();
  });
});
