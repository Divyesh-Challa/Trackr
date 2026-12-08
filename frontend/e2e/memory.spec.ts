import { test, expect } from "@playwright/test";
import { signIn, serviceGet, userIdFor } from "./helpers";

const facts = async (id: string) =>
  ((await serviceGet(`user_memory?user_id=eq.${id}&select=fact&order=created_at`)) as { fact: string }[]).map((m) => m.fact);

test("memories can be added, edited and forgotten on the profile", async ({ page }) => {
  const email = `memory-${Date.now()}@example.com`;
  await signIn(page, email);
  const id = await userIdFor(email);

  await page.goto("/settings/memory");
  const section = page.getByRole("region", { name: "What Trackr remembers" });
  await section.getByLabel("Add a memory").fill("Prefers backend roles");
  await section.getByRole("button", { name: "Remember" }).click();
  await expect(section.getByRole("list", { name: "Your memories" })).toContainText("Prefers backend roles");
  expect(await facts(id)).toEqual(["Prefers backend roles"]);

  await section.getByRole("button", { name: 'Edit "Prefers backend roles"' }).click();
  await section.getByLabel("Edit memory").fill("Prefers backend and infra roles");
  await section.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => facts(id)).toEqual(["Prefers backend and infra roles"]);

  await section.getByRole("button", { name: 'Forget "Prefers backend and infra roles"' }).click();
  await expect.poll(() => facts(id)).toEqual([]);
  await expect(section.getByRole("list", { name: "Your memories" })).toHaveCount(0);
});
