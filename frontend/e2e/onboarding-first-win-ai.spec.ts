import { expect, test } from "@playwright/test";
import { serviceGet, servicePost, signIn, userIdFor } from "./helpers";

const BULLET = "Built an internal billing tool used by the finance team";
const SKILLS = "Python, Docker, SQL";

// Intent: with AI on and a read resume, resume-first setup shows scored matches and tailors one bullet for the saved role.
// This path calls the real model, so it only runs when the dev server has an AI key and E2E_AI_ON=1; CI leaves it skipped.
test("resume-first setup with AI on: scored matches, then one tailored bullet beside its source", async ({ page }, info) => {
  test.skip(process.env.E2E_AI_ON !== "1" || info.project.name !== "desktop", "needs a live AI key");
  test.setTimeout(180_000);
  const email = `first-win-ai-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true });
  const user_id = await userIdFor(email);

  // Fixture jobs lack a description of 80+ characters, which tailoring needs; this job's required skills match the resume's skills line, which gives the % match.
  // The company name carries the stamp so reruns on one stack don't leave two jobs with the same button name.
  const stamp = Date.now();
  const company = `First Win Co ${stamp}`;
  await servicePost("jobs", {
    source: "greenhouse",
    source_id: `first-win-ai-${stamp}`,
    company_name: company,
    title: "Backend Intern",
    job_url: `https://example.com/first-win-ai-${stamp}`,
    job_url_canonical: `test:first-win-ai-${stamp}`,
    posted_at: new Date().toISOString(),
    description_md: "**Requirements**\n- Python and SQL for internal tools\n- Docker\n\nYou will build and maintain billing and reporting services with our finance team.",
  });
  const [entry] = await servicePost("resume_entries", [{ user_id, section: "experience", title: "Developer Intern", organization: "Acme", position: 0 }]);
  await servicePost("resume_bullets", [
    { user_id, entry_id: entry.id, section: "experience", heading: "", content: BULLET, position: 0 },
    // Same keys as the row above: PostgREST rejects a bulk insert whose rows differ in keys.
    { user_id, entry_id: null, section: "skills", heading: "Skills", content: SKILLS, position: 0 },
  ]);
  await page.reload();

  // A saved resume with bullets makes Tailor part of the setup: eight steps.
  await expect(page.getByText("Step 1 of 8")).toBeVisible();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Skip", exact: true }).click();

  const list = page.getByRole("list", { name: "Top matches" });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(list.getByText(/% match/).first()).toBeVisible();
  await list.getByRole("button", { name: `Save Backend Intern at ${company} to board` }).click();
  await expect(list.getByText("Saved")).toHaveCount(1);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Tailor one bullet", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Tailor one bullet" }).click();
  const source = page.getByTestId("tailor-source");
  // The model may pick the skills line, which is also sent as a bullet.
  await expect(source).toHaveText(new RegExp(`^(${BULLET}|${SKILLS})$`), { timeout: 120_000 });
  await expect(page.getByTestId("tailor-rewrite")).not.toBeEmpty();
  await page.screenshot({ path: process.env.E2E_AI_SHOT ?? "first-win-tailor.png" });

  const [app] = await serviceGet(`applications?select=status&user_id=eq.${user_id}`);
  expect(app.status).toBe("wishlist");
});

// Intent: dropping a resume starts reading at once with no button, the heard question can be answered while it reads,
// and Check what we read shows what was read, with the resume already saved. Calls the real model like the test above.
test("dropping a resume reads it at once and Check what we read shows the name, school and graduation", async ({ page }, info) => {
  test.skip(process.env.E2E_AI_ON !== "1" || info.project.name !== "desktop", "needs a live AI key");
  test.setTimeout(180_000);
  const email = `first-win-drop-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true });
  const user_id = await userIdFor(email);

  await page.locator("#resume-file").setInputFiles("e2e/fixtures/resume-sample.pdf");
  await expect(page.getByText("Reading your resume.")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "How did you hear about Trackr?", level: 1 })).toBeVisible();
  await page.getByText("A friend").click();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Check what we read", level: 1 })).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveValue("Ada Lovelace", { timeout: 120_000 });
  await expect(page.getByLabel("School")).toHaveValue(/University of Alberta/);
  await expect(page.getByLabel("Expected graduation")).toHaveValue("S2027");
  // The read resume is saved before Looks right is pressed.
  await expect.poll(async () => (await serviceGet(`resume_entries?select=id&user_id=eq.${user_id}`)).length).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Looks right" }).click();
  await expect(page.getByRole("heading", { name: "What you want", level: 1 })).toBeVisible();
  const [profile] = await serviceGet(`profiles?select=full_name,school,grad_term&id=eq.${user_id}`);
  expect(profile).toMatchObject({ full_name: "Ada Lovelace", grad_term: "S2027" });
});

// Intent: a resume that can't be read never dead-ends setup: the step says so and the student can continue.
// An oversized file fails before the model is called, so this one costs nothing.
test("a resume that fails to read says so and setup carries on to the matches", async ({ page }, info) => {
  test.skip(process.env.E2E_AI_ON !== "1" || info.project.name !== "desktop", "drop zone needs AI on");
  const email = `first-win-badread-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true });
  await page.locator("#resume-file").setInputFiles({ name: "big.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(4_200_000, "a") });
  await expect(page.getByText(/over 4 MB/)).toBeVisible();
  await expect(page.getByText("You can continue without it.")).toBeVisible();
  for (const heading of ["How did you hear about Trackr?", "Check what we read", "What you want", "Where you can work", "Your top matches"]) {
    await page.getByRole("button", { name: /^(Continue|Looks right)$/ }).click();
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
  }
});

// Intent: when Gemini answers busy, Check what we read says what failed and offers Try again, which reads the same file again.
// The read is stubbed with the server action's busy answer, so it costs nothing.
test("a busy answer on the resume read shows on Check what we read with a Try again that reads again", async ({ page }, info) => {
  test.skip(process.env.E2E_AI_ON !== "1" || info.project.name !== "desktop", "drop zone needs AI on");
  const email = `first-win-busy-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true });
  let reads = 0;
  // parseResumePdf is the only multipart server action on this page.
  await page.route("**/onboarding**", async (route) => {
    const req = route.request();
    if (req.method() !== "POST" || !req.headers()["next-action"] || !(req.headers()["content-type"] ?? "").startsWith("multipart/form-data")) return route.continue();
    reads += 1;
    await route.fulfill({
      status: 200,
      contentType: "text/x-component",
      body: `0:{"a":"$@1","f":"","b":"stub"}\n1:{"ok":false,"error":"AI tools are busy. Try again in a minute."}\n`,
    });
  });
  await page.locator("#resume-file").setInputFiles("e2e/fixtures/resume-sample.pdf");
  await expect(page.getByText(/AI tools are busy/)).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /^(Continue|Looks right)$/ }).click();
  await expect(page.getByRole("heading", { name: "Check what we read", level: 1 })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "AI tools are busy" })).toBeVisible();
  await expect(page.getByText("We didn't read a resume")).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => reads).toBe(2);
});
