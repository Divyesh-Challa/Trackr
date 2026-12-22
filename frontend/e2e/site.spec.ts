import { expect, test } from "@playwright/test";
import { serviceGet, servicePost, signIn } from "./helpers";

test("signed-out visitors get the landing page with live numbers and the sign-up path", async ({ page }) => {
  // A board role found 3 minutes after posting, so the hero panel has a row to show.
  const stamp = Date.now();
  const seen = new Date();
  const posted = new Date(seen.getTime() - 3 * 60_000 - 5_000);
  await servicePost("jobs", [{ source: "greenhouse", source_id: `landing-${stamp}`, company_name: "Landing Panel Co", title: `Panel Intern ${stamp}`, job_url: `https://example.com/landing/${stamp}`, job_url_canonical: `landing:${stamp}`, posted_at: posted.toISOString(), first_seen_at: seen.toISOString(), last_seen_at: seen.toISOString() }]);

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("minutes after they post. Free.");
  const lead = page.locator("main section").first();
  await expect(lead.getByText(/open roles at \d[\d,]* Canadian employers, and the boards of companies that are hiring are checked every 5 minutes/)).toBeVisible();
  // Some roles come from community lists, so the page never says every role is read from company boards.
  await expect(page.getByText(/straight from .*company job\s+boards/)).toHaveCount(0);
  await expect(lead.getByRole("link", { name: "Get started free" })).toHaveAttribute("href", "/login?next=/onboarding");
  await expect(lead.getByText("No card. The whole feed stays free.")).toBeVisible();

  const panel = page.getByRole("heading", { name: "Newest from company boards" }).locator("..");
  await expect(panel.getByText(`Panel Intern ${stamp}`)).toBeVisible();
  await expect(panel.getByRole("listitem").filter({ hasText: `Panel Intern ${stamp}` }).getByText("3 min", { exact: true })).toBeVisible();
  await expect(panel.getByText(/Median \d+ min from posting to Trackr, last 14 days|Minutes are measured from the posting time/)).toBeVisible();

  await expect(page.getByRole("heading", { name: "Tailoring that can't invent" })).toBeVisible();
  await expect(page.getByRole("table", { name: /compared with Canadian CS job boards/ })).toBeVisible();
  await expect(page.getByRole("tablist", { name: "How it works" })).toBeVisible();
  await expect(page.getByText("An average Waterloo co-op term paid $17,500 in 2025/26.").first()).toBeVisible();

  // The FAQ answers how Trackr differs and no longer names Workday as a board it reads.
  await page.getByRole("button", { name: "How is Trackr different from csjobs.ca or Simplify?" }).click();
  await expect(page.getByRole("region", { name: /How is Trackr different/ })).toContainText("press Submit yourself");
  await page.getByRole("button", { name: "Where do the jobs come from?" }).click();
  await expect(page.getByRole("region", { name: "Where do the jobs come from?" })).not.toContainText("Workday");

  await lead.getByRole("link", { name: /^Browse (\d[\d,]* )?roles$/ }).click();
  await expect(page).toHaveURL(/\/discover$/);
});

test("This week tiles open their feed filters", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop", "one pass is enough");
  // The fixture roles are older than a week, so post one now for the weekly counts.
  const stamp = Date.now();
  const now = new Date().toISOString();
  await servicePost("jobs", [{ source: "greenhouse", source_id: `week-${stamp}`, company_name: "Week Tile Co", title: `Week Co-op ${stamp}`, job_type: "coop", job_url: `https://example.com/week/${stamp}`, job_url_canonical: `week:${stamp}`, posted_at: now, first_seen_at: now, last_seen_at: now }]);
  await page.goto("/");
  const week = page.getByRole("region", { name: /What Canadian tech is hiring/ }).or(page.locator("section[aria-labelledby=week-title]"));
  const tiles = week.locator('a[href^="/discover?type=coop"], a[href="/internships"], a[href="/roles"], a[href="/companies"]');
  const first = tiles.first();
  await expect(first).toBeVisible();
  const href = await first.getAttribute("href");
  await first.click();
  await expect(page).toHaveURL(new RegExp(href!.split("?")[0]));
});

test("signed-in visitors go straight to Home, and /board needs sign-in", async ({ page }) => {
  await page.goto("/board");
  await expect(page).toHaveURL(/\/login\?next=%2Fboard/);
  await signIn(page, `e2e-site-${Date.now()}@test.local`);
  await page.goto("/");
  await expect(page).toHaveURL(/\/home$/);
});

test("phone layout: menu works and nothing scrolls sideways", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "mobile layout");
  for (const path of ["/", "/discover", "/login", "/internships/toronto", "/guide"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
  }
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  const menu = page.locator("#mobile-menu");
  await expect(menu.getByRole("link", { name: "Feed" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

test("feedback needs sign-in, then saves what was sent", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await page.goto("/feedback");
  await expect(page).toHaveURL(/\/login\?next=%2Ffeedback/);
  await signIn(page, `e2e-feedback-${Date.now()}@test.local`);
  await page.goto("/feedback");
  const message = `The Ottawa filter misses a job ${Date.now()}`;
  await page.getByRole("button", { name: "Wrong job data" }).click();
  await page.getByLabel("Details").fill(message);
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expect(page.getByRole("heading", { name: "Thank you" })).toBeVisible();
  const rows = await serviceGet(`feedback?select=kind&message=eq.${encodeURIComponent(message)}`);
  expect(rows).toEqual([{ kind: "job_data" }]);
});

test("browse pages list live roles, link into Discover, and job pages show related roles", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await page.goto("/internships/toronto");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tech internships and co-ops in Toronto");
  const firstJob = page.locator('main a[href^="/discover/"]').first();
  await expect(firstJob).toBeVisible();
  await page.getByRole("link", { name: /Filter and sort all/ }).click();
  await expect(page).toHaveURL(/\/discover\?city=Toronto/);
  await expect(page.getByRole("button", { name: /Remove filter Toronto area/ })).toBeVisible();

  await page.goto("/roles/nope");
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(/internships/);

  await page.goto("/internships/toronto");
  await firstJob.click();
  await expect(page).toHaveURL(/\/discover\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("main").getByRole("link", { name: "All jobs" })).toBeVisible();
});

test("the guide and the landing's demos work without an account", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await page.goto("/guide");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Landing a tech internship in Canada");
  await page.goto("/");
  await page.getByRole("tab", { name: /Tailor/ }).click();
  await expect(page.getByText("Same facts, the job's words.", { exact: false })).toBeVisible({ timeout: 8000 });
  // The closing quick filter lands in the feed with both filters applied.
  await page.getByText("Data & ML", { exact: true }).click();
  await page.getByRole("button", { name: "Show roles" }).click();
  await expect(page).toHaveURL(/\/discover\?discipline=data_ml&term=/);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "By city" }).or(page.getByRole("navigation", { name: "Jobs by city" }))).toBeVisible();
});

test("company pages list open roles and hiring history", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await page.goto("/companies");
  await expect(page.getByRole("heading", { name: "Companies hiring in Canada" })).toBeVisible();
  await page.getByRole("link", { name: /^Fixture Labs/ }).first().click();
  await expect(page).toHaveURL(/\/companies\/fixture-labs$/);
  await expect(page.getByRole("heading", { name: "Fixture Labs", level: 1 })).toBeVisible();
  // One posting is too little history to chart.
  await expect(page.getByRole("region", { name: "New postings by month" })).toHaveCount(0);
  await expect(page.locator('main a[href^="/discover/"]').first()).toBeVisible();
  expect((await page.goto("/companies/no-such-company"))?.status()).toBe(404);
});

test("a company's hiring history leads its page, with a text table, and phones don't scroll sideways", async ({ page }) => {
  const stamp = Date.now();
  const month = (back: number) => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - back, 10)).toISOString();
  for (const [i, back] of [0, 0, 1, 2, 2, 3].entries()) {
    await servicePost("jobs", [{ source: "greenhouse", source_id: `hist-${i}-${stamp}`, company_name: "History Fixture Co", title: `Intern ${i}`, job_url: `https://example.com/hist/${i}/${stamp}`, job_url_canonical: `hist:${i}:${stamp}`, first_seen_at: month(back), last_seen_at: month(back) }]);
  }
  await page.goto("/companies/history-fixture-co");
  const chart = page.getByRole("region", { name: "New postings by month" });
  await expect(chart).toBeVisible();
  await expect(chart.getByRole("table", { name: /New postings by month at History Fixture Co/ })).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("job pages keep Apply in reach and show the company", async ({ page }, info) => {
  // Short enough that the fixture job's header scrolls out of view.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 500 });
  await page.goto("/companies/fixture-labs");
  await page.locator('main a[href^="/discover/"]').first().click();
  await expect(page).toHaveURL(/\/discover\/[0-9a-f-]{36}$/, { timeout: 20_000 });
  await expect(page.getByRole("region", { name: "Quick actions" })).toHaveCount(0);

  // Scroll again until hydration has attached the observer.
  const bar = page.getByRole("region", { name: "Quick actions" });
  await expect(async () => {
    // Desktop scrolls through Lenis, which only follows real wheel input.
    if (info.project.name === "desktop") {
      await page.mouse.move(800, 300); // over the content, not the sidebar
      await page.mouse.wheel(0, 2000);
    }
    else await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(bar).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await expect(bar.getByRole("link", { name: "Apply" })).toHaveAttribute("target", "_blank");

  test.skip(info.project.name !== "desktop", "the snapshot link is checked once");
  await page.getByRole("link", { name: "Hiring history" }).click();
  await expect(page).toHaveURL(/\/companies\/fixture-labs$/);
});
