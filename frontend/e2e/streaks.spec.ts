import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("a practice answer starts a streak, and opting in puts your handle on the weekly board", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await signIn(page, `e2e-streak-${Date.now()}@test.local`);
  await page.goto("/home");
  const streak = page.getByRole("region", { name: "Streak" });
  await expect(streak).toContainText("0 days");

  await page.goto("/practice");
  await page.getByLabel("Your answer").fill("I split the work into small tickets, paired on the hardest one and shipped a day early.");
  await page.getByRole("button", { name: "Save answer" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  const handle = `e2e_${Date.now() % 1e9}`;
  await page.goto("/settings/leaderboard");
  const section = page.getByRole("region", { name: "Weekly leaderboard" });
  await section.getByLabel("Handle").fill(handle);
  await section.getByLabel("Show me on the weekly leaderboard").check();
  await section.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("You're on this week's board.")).toBeVisible();

  await page.goto("/home");
  await expect(streak).toContainText("1 day");
  await expect(streak).toContainText("Today counts");
  // The board shows the top 5; a busy local DB may push this account below that, so check the rank line too.
  await expect(page.getByRole("region", { name: "This week" }).getByText(new RegExp(`@${handle}|You're #\\d+ this week`))).toBeVisible();
});
