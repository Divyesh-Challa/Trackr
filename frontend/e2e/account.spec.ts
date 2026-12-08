import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { serviceGet, signIn, userIdFor } from "./helpers";

test("export includes every section, then delete removes the account", async ({ page }, info) => {
  const email = `account-${info.project.name}-${Date.now()}@example.com`;
  await signIn(page, email);
  const userId = await userIdFor(email);
  await page.goto("/settings/account");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const data = JSON.parse(await readFile((await (await download).path())!, "utf8"));
  for (const key of ["profile", "applications", "application_answers", "submission_receipts", "resume_entries", "resume_bullets", "subscription", "api_tokens"]) {
    expect(data).toHaveProperty(key);
  }
  expect(data.account.email).toBe(email);

  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByLabel("Type DELETE to confirm.").fill("DELETE");
  await page.getByRole("button", { name: "Delete forever" }).click();
  await expect(page.getByText("Your account and all its data were deleted.")).toBeVisible();
  expect(await serviceGet(`profiles?id=eq.${userId}&select=id`)).toEqual([]);
});
