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
