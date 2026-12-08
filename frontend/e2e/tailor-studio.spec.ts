import { expect, test } from "@playwright/test";
import { serviceGet, servicePost, signIn, userIdFor } from "./helpers";

// The AI call itself isn't exercised (there is no e2e stub for it): a saved tailoring is seeded the way the
// studio stores one after a run, and the Tailor button is only checked to be present.
test("tailor studio: toggle, highlights, include/exclude, track and download", async ({ page }, info) => {
  const email = `tailor-studio-${Date.now()}-${info.project.name}@test.local`;
  await signIn(page, email);
  const user_id = await userIdFor(email);
  const [job] = (await serviceGet("jobs?select=id,title,company_name&job_url_canonical=eq.careers.example.com/jobs/3")) as { id: string; title: string; company_name: string }[];

  const [work, project] = await servicePost("resume_entries", [
    { user_id, section: "experience", title: "Developer Intern", organization: "Acme", position: 0 },
    { user_id, section: "project", title: "Chess Engine", organization: "", position: 1 },
  ]);
  const bullets = await servicePost("resume_bullets", [
    { user_id, entry_id: work.id, section: "experience", heading: "", content: "Built an internal billing tool", position: 0 },
    { user_id, entry_id: work.id, section: "experience", heading: "", content: "Wrote integration tests", position: 1 },
    { user_id, entry_id: project.id, section: "project", heading: "", content: "Wrote a minimax search", position: 0 },
  ]);
  const [b1, , b3] = bullets as { id: string; content: string }[];
  const tailoring = {
    bullets: [
      { bullet_id: b1.id, text: "Built a Python billing tool", why: "The role asks for Python", reverted: false, source: { id: b1.id, heading: "", content: b1.content } },
      { bullet_id: b3.id, text: b3.content, why: "Same", reverted: false, source: { id: b3.id, heading: "", content: b3.content } },
    ],
    matched_keywords: ["Python"],
    gaps: ["SQL"],
  };

  await page.goto("/resume/tailor?job=00000000-0000-4000-8000-000000000000");
  await expect(page.getByText("This page isn't here")).toBeVisible();

  await page.goto(`/resume/tailor?job=${job.id}`);
  await expect(page.getByRole("heading", { level: 1, name: job.title })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Original" })).toHaveAttribute("aria-selected", "true");
  const preview = page.getByRole("article", { name: "Resume preview" });
  await expect(preview.locator("li")).toHaveCount(3);
  await expect(page.getByRole("button", { name: /Tailor my resume/ }).or(page.getByText("AI tools are coming soon."))).toBeVisible();

  // What the studio saves after a tailoring run.
  await page.evaluate(([key, value]) => sessionStorage.setItem(key, value), [`trackr:tailor-studio:${job.id}`, JSON.stringify(tailoring)]);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Tailored" })).toHaveAttribute("aria-selected", "true");
  await expect(preview.locator("li")).toHaveText(["Built a Python billing tool", b3.content]);
  await expect(preview.locator("li[data-changed=true]")).toHaveText(["Built a Python billing tool"]);
  const changes = page.getByRole("region", { name: /What changed/ });
  await expect(changes).toContainText("Built an internal billing tool");
  await expect(page.getByRole("region", { name: "Added keywords" })).toContainText("Python");
  await expect(page.getByRole("region", { name: "Still missing" })).toContainText("SQL");

  await page.getByRole("tab", { name: "Original" }).click();
  await expect(preview.locator("li")).toHaveCount(3);
  await expect(preview.locator("li[data-changed=true]")).toHaveCount(0);
  await page.getByRole("tab", { name: "Tailored" }).click();

  await page.getByRole("checkbox", { name: /Chess Engine/ }).uncheck();
  await expect(preview).not.toContainText("Chess Engine");
  await expect(preview.locator("li")).toHaveCount(1);

  await page.getByRole("button", { name: "Track this role" }).click();
  await expect(page.getByText("Tracked", { exact: true })).toBeVisible();
  const apps = (await serviceGet(`applications?select=id&user_id=eq.${user_id}&job_id=eq.${job.id}`)) as unknown[];
  expect(apps).toHaveLength(1);

  await page.getByRole("button", { name: "Download" }).click();
  await expect(page).toHaveURL(/\/resume\?tailored=1/);
  await expect(page.getByRole("article", { name: "Resume preview" }).locator("li")).toHaveText(["Built a Python billing tool"]);
});
