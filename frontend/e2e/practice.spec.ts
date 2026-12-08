import { expect, test } from "@playwright/test";
import { serviceGet, signIn, userIdFor } from "./helpers";

test("practice: pick a question type, save an answer, see it in history, delete it", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `e2e-practice-${Date.now()}@test.local`;
  await signIn(page, email);
  await page.goto("/practice");
  await expect(page.getByRole("heading", { name: "Interview practice", level: 1 })).toBeVisible();

  await page.getByRole("tab", { name: "Your field" }).click();
  await page.getByRole("combobox").selectOption("data_ml");
  const question = page.getByRole("region", { name: "Question" }).getByRole("heading", { level: 2 });
  const prompt = (await question.textContent())!;

  const answer = `I'd compare validation loss with training loss, then add regularization. ${Date.now()}`;
  await page.getByLabel("Your answer").fill(answer);
  await page.getByRole("button", { name: "Save answer" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(question).toHaveText(prompt);

  const history = page.getByRole("region", { name: "Your answers" });
  await expect(history.getByText(prompt)).toBeVisible();
  const uid = await userIdFor(email);
  expect(await serviceGet(`practice_answers?select=answer&user_id=eq.${uid}`)).toEqual([{ answer }]);

  await history.getByText(prompt).click();
  await history.getByRole("button", { name: "Delete" }).click();
  await expect(history).toBeHidden();
  expect(await serviceGet(`practice_answers?select=id&user_id=eq.${uid}`)).toEqual([]);
});

test("practice roadmap: tabs, real progress, guides", async ({ page }) => {
  const email = `e2e-roadmap-${Date.now()}@test.local`;
  await signIn(page, email);
  await page.goto("/practice");
  await expect(page.getByRole("tab", { name: "Today", selected: true })).toBeVisible();

  await page.getByRole("tab", { name: "Interview prep" }).click();
  await expect(page).toHaveURL(/tab=prep/);
  const row = page.getByRole("list", { name: "Topics" }).getByRole("listitem").filter({ hasText: "Behavioural" });
  await expect(row).toContainText("0 /");
  await expect(page.getByRole("region", { name: "Next question" })).toBeVisible();

  await page.getByRole("region", { name: "Next question" }).getByRole("button", { name: "Answer it" }).click();
  await expect(page.getByRole("tab", { name: "Today", selected: true })).toBeVisible();
  await page.getByLabel("Your answer").fill(`I led the team through a tight deadline and shipped. ${Date.now()}`);
  await page.getByRole("button", { name: "Save answer" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.getByRole("tab", { name: "Interview prep" }).click();
  await expect(row).toContainText("1 /");

  await page.getByRole("tab", { name: "Interview prep" }).press("ArrowRight");
  await expect(page).toHaveURL(/tab=guides/);
  await expect(page.getByRole("list", { name: "Guides" }).getByRole("link").first()).toHaveAttribute("href", /^\/blog\//);

  await page.goto("/practice?tab=prep");
  await expect(page.getByRole("tab", { name: "Interview prep", selected: true })).toBeVisible();
});
