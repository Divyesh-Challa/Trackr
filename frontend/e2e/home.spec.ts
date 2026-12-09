import { test, expect } from "@playwright/test";
import { signIn } from "./helpers";

test("signed-in visitors land on Home with their numbers and top matches", async ({ page }, info) => {
  await signIn(page, `home-${Date.now()}@test.local`);
  await page.goto("/");
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole("heading", { level: 1, name: /Welcome back/ })).toBeVisible();

  // One prioritised list; counts live in the nav and the feed, not repeated here.
  await expect(page.getByRole("region", { name: "Needs you today" }).getByText("Add your résumé")).toBeVisible();
  await expect(page.getByText(/things? needs? you today|Nothing needs you/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Your loop" })).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Your week" }).getByText("Streak")).toBeVisible();
  await expect(page.getByRole("region", { name: "Top matches for you" }).getByRole("listitem").first()).toBeVisible();

  if (info.project.name === "desktop") {
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  } else {
    await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  }

  // Top matches moved here from the tracker.
  await page.goto("/board");
  await expect(page.getByRole("region", { name: "Top matches for you" })).toHaveCount(0);
});
