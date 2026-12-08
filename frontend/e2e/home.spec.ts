import { test, expect } from "@playwright/test";
import { signIn } from "./helpers";

test("signed-in visitors land on Home with their numbers and top matches", async ({ page }, info) => {
  await signIn(page, `home-${Date.now()}@test.local`);
  await page.goto("/");
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole("heading", { level: 1, name: /Welcome back/ })).toBeVisible();

  await expect(page.getByRole("region", { name: "Live today" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Next moves" }).getByText("Add your résumé")).toBeVisible();
  await expect(page.getByRole("region", { name: "Your loop" })).toBeVisible();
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
