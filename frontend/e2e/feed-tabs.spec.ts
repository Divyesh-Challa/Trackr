import { expect, test, type Page } from "@playwright/test";
import { servicePost, signIn, userIdFor } from "./helpers";

const results = (page: Page) => page.getByRole("list", { name: "Job results" });
const tabs = (page: Page) => page.getByRole("group", { name: "Which listings" });
const count = async (page: Page, tab: string) => (await tabs(page).getByRole("button", { name: tab }).locator("span").innerText()).trim();

// Clicks before hydration are lost, so retry until the URL follows.
const openTab = (page: Page, name: string, url: RegExp) =>
  expect(async () => {
    await tabs(page).getByRole("button", { name }).click();
    await expect(page).toHaveURL(url, { timeout: 2000 });
  }).toPass();

const JOB = "Gameplay Programmer Co-op at Fixture Games";
const OTHER = "DevOps Intern (Summer 2027) at Fixture Cloud";

test("tabs count the viewer's own rows; track, hide and unhide move them", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await signIn(page, `e2e-feedtabs-${Date.now()}@test.local`);
  await page.goto("/discover?all=1");

  expect(await count(page, "Saved")).toBe("0");
  expect(await count(page, "Applied")).toBe("0");
  expect(await count(page, "Hidden")).toBe("0");

  // Track one job: the card shows Tracked and the Saved tab lists it.
  const row = results(page).getByRole("listitem").filter({ hasText: "Fixture Games" });
  const track = row.getByRole("button", { name: `Track ${JOB}` });
  const saved = page.waitForResponse((r) => r.url().includes("/applications") && r.request().method() === "POST");
  await track.click();
  await saved;
  await expect(row.getByText("Tracked")).toBeVisible();
  await page.goto("/discover?all=1");
  expect(await count(page, "Saved")).toBe("1");
  await openTab(page, "Saved", /tab=saved/);
  await expect(results(page).getByRole("listitem")).toHaveCount(1);
  await expect(results(page)).toContainText("Fixture Games");
  await openTab(page, "Applied", /tab=applied/);
  await expect(results(page)).toContainText("Nothing applied yet");

  // Hide one: Hidden counts it, and restoring clears it.
  await page.goto("/discover?all=1");
  await results(page).getByRole("button", { name: `Hide ${OTHER}` }).click();
  await expect(results(page)).not.toContainText("Fixture Cloud");
  await page.reload();
  expect(await count(page, "Hidden")).toBe("1");
  await openTab(page, "Hidden", /tab=hidden/);
  await expect(results(page)).toContainText("Fixture Cloud");
  const restored = page.waitForResponse((r) => r.url().includes("/job_hides") && r.request().method() === "DELETE");
  await results(page).getByRole("button", { name: `Restore ${OTHER}` }).click();
  await restored;
  await page.goto("/discover?all=1");
  expect(await count(page, "Hidden")).toBe("0");
});

test("card actions: Tailor links to the tailor page, Ask Scout asks about the job", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await signIn(page, `e2e-feedcard-${Date.now()}@test.local`);
  await page.goto("/discover?all=1");

  const tailor = results(page).getByRole("link", { name: `Tailor your resume for ${JOB}` });
  await expect(tailor).toHaveAttribute("href", /^\/resume\/tailor\?job=[0-9a-f-]{36}$/);

  // Scout is only offered where the host has AI switched on (CI doesn't), so check the button only when it's there.
  const ask = results(page).getByRole("button", { name: `Ask Scout about ${JOB}` });
  if (await ask.count()) {
    await ask.click();
    await expect(page.getByRole("textbox", { name: /ask scout|message/i }).first()).toHaveValue(
      `Is Gameplay Programmer Co-op at Fixture Games a good fit for me?`
    );
  } else {
    await expect(results(page).getByRole("button", { name: /^Ask Scout about/ })).toHaveCount(0);
  }
});

test("a row shows one match pill; the breakdown lives in the job panel", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const stamp = Date.now();
  const company = `Bars Fixture ${stamp}`;
  await servicePost("jobs", {
    source: "greenhouse",
    source_id: `bars-${stamp}`,
    company_name: company,
    title: "Data Intern",
    job_url: `https://example.com/bars-${stamp}`,
    job_url_canonical: `test:bars-${stamp}`,
    description_md: "**Requirements**\n- Python and SQL\n\n**Nice to have**\n- Docker\n- Terraform",
  });
  const email = `e2e-bars-${stamp}@test.local`;
  await signIn(page, email);
  await page.goto(`/discover?all=1&q=${encodeURIComponent(company)}`);
  const row = results(page).getByRole("listitem").filter({ hasText: company });
  await expect(row).toBeVisible();
  await expect(row.getByText(/% match/)).toHaveCount(0);

  await servicePost("resume_bullets", { user_id: await userIdFor(email), section: "skills", heading: "Skills", content: "Python, Docker" });
  await page.reload();
  await expect(row.getByText(/% match/)).toBeVisible();
  await row.getByRole("button").first().click();
  const panel = page.getByRole("region", { name: "How you match" });
  await expect(panel.getByText("Required · 1 of 2 on your resume")).toBeVisible();
  await expect(panel.getByText("Nice to have · 1 of 2 on your resume")).toBeVisible();
});

test("a bare /discover still opens on the saved feed defaults", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await signIn(page, `e2e-feeddef-${Date.now()}@test.local`);
  await page.goto("/discover");
  // No saved defaults for a fresh account: stays on /discover with the For you tab pressed.
  await expect(tabs(page).getByRole("button", { name: /^For you/ })).toHaveAttribute("aria-pressed", "true");
});
