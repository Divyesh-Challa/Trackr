import { expect, test } from "@playwright/test";
import { servicePost, signIn, userIdFor } from "./helpers";

test("a job page splits required and nice-to-have skills and weighs them against my resume", async ({ page }) => {
  const stamp = Date.now();
  const [job] = await servicePost("jobs", {
    source: "greenhouse",
    source_id: `match-${stamp}`,
    company_name: "Match Fixture Co",
    title: "Data Intern",
    job_url: `https://example.com/match-${stamp}`,
    job_url_canonical: `test:match-${stamp}`,
    description_md: "**Requirements**\n- Python and SQL\n\n**Nice to have**\n- Docker\n- Terraform",
  });

  const email = `match-${stamp}@example.com`;
  await signIn(page, email);
  await page.goto(`/discover/${job.id}`);
  const panel = page.getByRole("region", { name: "Skills mentioned" });
  await expect(panel.getByRole("list", { name: "Required skills" })).toContainText("Python");
  await expect(panel.getByRole("list", { name: "Nice to have skills" })).toContainText("Terraform");
  await expect(panel.getByRole("link", { name: "Add your skills to your resume" })).toBeVisible();

  await servicePost("resume_bullets", { user_id: await userIdFor(email), section: "skills", heading: "Skills", content: "Python, Docker" });
  await page.reload();
  const match = page.getByRole("region", { name: "How you match" });
  // Required Python + SQL weigh 2 each, Docker + Terraform 1 each: (2 + 1) / 6 = 50%.
  await expect(match).toContainText("50% skill match");
  await expect(match).toContainText("1 of 2 on your resume");
});
