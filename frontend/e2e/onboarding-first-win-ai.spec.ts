import { expect, test } from "@playwright/test";
import { serviceGet, servicePost, signIn, userIdFor } from "./helpers";

// Intent: with AI on and a read resume, first-win onboarding shows scored matches and tailors one bullet for the saved role.
// This path calls the real model, so it only runs when the dev server has an AI key and E2E_AI_ON=1; CI leaves it skipped.
test("first-win onboarding with AI on: scored matches, then one tailored bullet beside its source", async ({ page }, info) => {
  test.skip(process.env.E2E_AI_ON !== "1" || info.project.name !== "desktop", "needs a live AI key");
  test.setTimeout(180_000);
  const email = `first-win-ai-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true, tour: true, variant: "first_win" });
  const user_id = await userIdFor(email);

  const [entry] = await servicePost("resume_entries", [{ user_id, section: "experience", title: "Developer Intern", organization: "Acme", position: 0 }]);
  await servicePost("resume_bullets", [
    { user_id, entry_id: entry.id, section: "experience", heading: "", content: "Built an internal billing tool used by the finance team", position: 0 },
    { user_id, section: "skills", heading: "Skills", content: "Python, Docker, SQL" },
  ]);
  await page.reload();

  await expect(page.getByText("Step 1 of 5")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  const list = page.getByRole("list", { name: "Top matches" });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(list.getByText(/% match/).first()).toBeVisible();
  await list.getByRole("button", { name: /to board$/ }).first().click();
  await expect(list.getByText("Saved")).toHaveCount(1);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Tailor", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Tailor one bullet" }).click();
  const source = page.getByTestId("tailor-source");
  await expect(source).toHaveText("Built an internal billing tool used by the finance team", { timeout: 120_000 });
  await expect(page.getByTestId("tailor-rewrite")).not.toBeEmpty();
  await page.screenshot({ path: process.env.E2E_AI_SHOT ?? "first-win-tailor.png" });

  const [app] = await serviceGet(`applications?select=status&user_id=eq.${user_id}`);
  expect(app.status).toBe("wishlist");
});
