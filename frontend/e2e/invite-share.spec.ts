import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { serviceGet, servicePost, signIn, userIdFor } from "./helpers";

async function moveViaDrawer(page: Page, role: string, to: string) {
  await page.getByRole("button", { name: new RegExp(`^${role} at`) }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Status" }).click();
  await page.getByRole("menuitemradio", { name: to }).or(page.getByRole("option", { name: to })).or(page.getByRole("menuitem", { name: to })).first().click();
  await page.keyboard.press("Escape");
}

const eventNames = async (userId: string) =>
  (await serviceGet(`events?user_id=eq.${userId}&select=name,props`)) as { name: string; props: Record<string, unknown> }[];

test.describe("invite and share prompts", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "desktop", "moves go through the desktop drawer; one pass is enough");
  });

  test("moving to Offer shows the invite link once, copies it, and makes an opt-in share image", async ({ page, context }) => {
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
    const prompt = page.getByRole("complementary", { name: "Invite a friend" });
    await expect(prompt).toBeVisible();
    const link = await prompt.getByLabel("Your invite link").inputValue();
    expect(link).toMatch(/\/\?ref=[a-z0-9]{8}$/);

    await prompt.getByRole("button", { name: "Copy link" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

    // Offer card: the company is only on the image if ticked. Nothing is sent anywhere on the way.
    const uploads: string[] = [];
    page.on("request", (r) => r.method() === "POST" && r.postData()?.includes("PNG") && uploads.push(r.url()));
    await prompt.getByRole("button", { name: "Make a share image" }).click();
    await expect(prompt.getByRole("checkbox", { name: /Include Shopify/ })).not.toBeChecked();
    const [download] = await Promise.all([page.waitForEvent("download"), prompt.getByRole("button", { name: "Share image" }).click()]);
    expect(download.suggestedFilename()).toBe("trackr-offer.png");
    const bytes = readFileSync((await download.path())!);
    expect(bytes.subarray(1, 4).toString()).toBe("PNG");
    expect(uploads).toEqual([]);

    await expect
      .poll(async () => (await eventNames(userId)).map((e) => e.name).sort())
      .toEqual(["invite_copied", "invite_shown", "share_created"]);
    const created = (await eventNames(userId)).find((e) => e.name === "share_created")!;
    expect(created.props).toEqual({ kind: "offer", method: "download", company_included: false });

    // Dismissed and moved away and back: the same application does not ask again.
    await prompt.getByRole("button", { name: "Dismiss" }).click();
    await moveViaDrawer(page, "Offer Intern", "Interviewing");
    await moveViaDrawer(page, "Offer Intern", "Offer");
    await expect(prompt).toHaveCount(0);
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
    const prompt = page.getByRole("complementary", { name: "Invite a friend" });

    await moveViaDrawer(page, "First Role", "Applied");
    await expect(prompt).toBeVisible();
    await prompt.getByRole("button", { name: "Dismiss" }).click();
    await moveViaDrawer(page, "Second Role", "Applied");
    await expect(page.getByText("Moved to Applied").last()).toBeVisible();
    await expect(prompt).toHaveCount(0);

    await page.goto("/home");
    await expect(prompt).toHaveCount(0);
    await page.goto("/home?upgraded=1");
    await expect(prompt).toBeVisible();
    await expect(prompt).toContainText("You're on Pro");
  });

  test("where the browser can share files, the image goes to navigator.share and not to a download", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "canShare", { value: () => true });
      Object.defineProperty(navigator, "share", {
        value: async (data: { files: File[]; text: string }) => {
          (window as unknown as { shared: { name: string; type: string; text: string } }).shared = {
            name: data.files[0].name, type: data.files[0].type, text: data.text,
          };
        },
      });
    });
    const email = `e2e-invite3-${Date.now()}@test.local`;
    await signIn(page, email);
    const userId = await userIdFor(email);
    await servicePost("applications", { user_id: userId, company_name: "Acme", role_title: "Share Role", status: "wishlist" });
    await page.reload();
    await moveViaDrawer(page, "Share Role", "Applied");
    const prompt = page.getByRole("complementary", { name: "Invite a friend" });
    await prompt.getByRole("button", { name: "Share my season" }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { shared?: { name: string } }).shared?.name)).toBe("trackr-season.png");
    const shared = await page.evaluate(() => (window as unknown as { shared: { type: string; text: string } }).shared);
    expect(shared.type).toBe("image/png");
    expect(shared.text).toMatch(/^Join me on Trackr: .*\/\?ref=[a-z0-9]{8}$/);
    await expect.poll(async () => (await eventNames(userId)).find((e) => e.name === "share_created")?.props).toEqual({ kind: "season", method: "share", company_included: false });
  });
});
