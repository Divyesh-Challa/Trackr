import { expect, test, type Page } from "@playwright/test";
import { serviceGet, servicePatch, signIn, userIdFor } from "./helpers";

const events = async (userId: string) =>
  (await serviceGet(`events?select=name,props&user_id=eq.${userId}&order=id`)) as { name: string; props: Record<string, unknown> }[];

const heading = (page: Page, name: string) => expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();

/** Open roles passing a PostgREST filter, read straight from the jobs table: what the live count on setup should say. */
const openRoles = async (filter: string) => ((await serviceGet(`jobs?select=id&is_active=eq.true&${filter}`)) as unknown[]).length;
const countLine = (page: Page) => page.getByRole("status", { name: "Matching roles" });
const picksMatch = (n: number) => new RegExp(`^${n} open roles? match(es)? your picks\\.$`);

// The e2e stack runs with AI off, so resume reading is unavailable here and Tailor is left out: seven steps.
test("first-run setup by keyboard: resume, heard, check, wants, work, matches, trial card", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const stamp = Date.now();
  const email = `onboard-start-${stamp}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true });
  const userId = await userIdFor(email);

  // Full screen: its own wordmark, step counter and Log out, with no app tabs or site footer around it.
  await expect(page.getByText("Step 1 of 7")).toBeVisible();
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Find" })).toHaveCount(0);

  // Resume reading is off here, so the step says so and Continue moves on.
  await heading(page, "Start with your resume");
  await expect(page.getByText("Reading your resume isn't available right now.")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).focus();
  await page.keyboard.press("Enter");

  await heading(page, "How did you hear about Trackr?");
  await page.getByLabel("Reddit or Discord").focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");

  await heading(page, "Check what we read");
  await page.getByLabel("Full name").fill(`Ada ${stamp}`);
  await page.getByLabel("School").fill("University of Waterloo");
  await page.getByLabel("Expected graduation").selectOption(`S${new Date().getFullYear() + 1}`);
  await page.getByRole("button", { name: "Looks right" }).click();

  // Each pick shows how many open roles it leaves: Data & ML roles in British Columbia or remote in Canada.
  await heading(page, "What you want");
  await page.getByText("British Columbia").click();
  await page.getByRole("group", { name: "Fields" }).getByText("Data & ML").click();
  const bcData = "disciplines=ov.{data_ml}&or=(province.in.(BC),and(province.is.null,work_model.eq.remote))";
  await expect(countLine(page)).toHaveText(picksMatch(await openRoles(bcData)));
  await page.getByRole("button", { name: "Continue" }).click();

  // A study permit turns the eligible-only filter on by default, and the count drops roles that need citizenship or clearance.
  await heading(page, "Where you can work");
  await page.getByLabel("Study permit").check();
  await expect(page.getByLabel(/Only show roles I'm eligible for/)).toBeChecked();
  await expect(countLine(page)).toHaveText(picksMatch(await openRoles(`${bcData}&citizenship_required=eq.false&clearance_required=eq.false`)));
  // Enter with nothing focused continues too.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Enter");

  // Matches greets the student by the name they checked and names the answers that picked its roles.
  await heading(page, "Ada, your top matches");
  await expect(page.getByRole("list", { name: "Your answers" }).getByRole("listitem")).toHaveText(["Data & ML", "British Columbia", "Roles you're eligible for"]);
  const list = page.getByRole("list", { name: "Top matches" });
  // Matches follow the feed defaults just saved (BC, Data & ML, eligible only), so the fixture jobs leave fewer than three.
  await expect(list.getByRole("listitem").first()).toBeVisible();
  await expect(list.getByText(/% match/)).toHaveCount(0); // no scores without a read resume
  await list.getByRole("button", { name: /to board$/ }).first().click();
  await expect(list.getByText("Saved")).toHaveCount(1);
  // The morning email is asked here, under the roles it would send, and not on What you want. A new profile starts
  // opted in, so the box starts ticked; turning it off here is the choice the profile and onboarding_done must keep.
  const morningEmail = page.getByLabel(/Email me new roles like these each morning/);
  await expect(morningEmail).toBeChecked();
  await morningEmail.uncheck();
  await page.getByRole("button", { name: "Continue" }).click();

  await heading(page, "Try Pro free");
  // Enter never starts checkout from the trial card.
  let checkoutPosts = 0;
  await page.route("**/api/billing/checkout", (route) => {
    checkoutPosts++;
    return route.abort();
  });
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  expect(checkoutPosts).toBe(0);
  await heading(page, "Try Pro free");
  await page.unroute("**/api/billing/checkout");
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/board/);

  const [profile] = await serviceGet(`profiles?select=full_name,school,grad_term,target_provinces,feed_defaults,toured_at,digest_opt_in&id=eq.${userId}`);
  expect(profile.full_name).toBe(`Ada ${stamp}`);
  expect(profile.school).toBe("University of Waterloo");
  expect(profile.grad_term).toBe(`S${new Date().getFullYear() + 1}`);
  expect(profile.target_provinces).toEqual(["BC"]);
  expect(profile.feed_defaults).toBe("province=BC&discipline=data_ml&eligible=1");
  expect(profile.digest_opt_in).toBe(false);
  expect(profile.toured_at).not.toBeNull();
  const [src] = await serviceGet(`signup_sources?select=heard_from&user_id=eq.${userId}`);
  expect(src.heard_from).toBe("community");
  const [app] = await serviceGet(`application_profiles?select=onboarded_at,work_auth&user_id=eq.${userId}`);
  expect(app.onboarded_at).not.toBeNull();
  expect(app.work_auth.Canada.basis).toBe("Study permit");

  const log = await events(userId);
  const steps = log.filter((e) => e.name === "onboarding_step");
  expect(steps.map((e) => e.props.step)).toEqual(["Resume", "How you heard about Trackr", "Check what we read", "What you want", "Where you can work", "Matches", "Trial card"]);
  expect(new Set(steps.map((e) => e.props.variant))).toEqual(new Set(["resume_first"]));
  // Finishing records what the student got out of setup, not only that they finished it.
  expect(log.find((e) => e.name === "onboarding_done")?.props).toEqual({ variant: "resume_first", roles_saved: 1, tailored: false, resume: false, digest: false });

  // The feed opens with the eligible-only filter, and "all=1" keeps it unfiltered.
  await page.goto("/discover");
  await expect(page).toHaveURL(/\/discover\?province=BC&discipline=data_ml&eligible=1$/);
});

// Intent: the onboarding study video "I Analyzed 1,240 App Onboarding Flows" ("Make personalization visible", at 3:00): every answer visibly changes the roles setup will show.
test("the count of matching roles follows each answer, eligible-only included", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await signIn(page, `onboard-count-${Date.now()}@test.local`, { stayOnOnboarding: true });
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Skip", exact: true }).click();

  await heading(page, "What you want");
  await page.getByRole("group", { name: "Fields" }).getByText("Hardware").click();
  const hardware = await openRoles("disciplines=ov.{hardware}");
  await expect(countLine(page)).toHaveText(picksMatch(hardware));
  await page.getByRole("button", { name: "Continue" }).click();

  await heading(page, "Where you can work");
  await expect(countLine(page)).toHaveText(picksMatch(hardware));
  await page.getByLabel(/Only show roles I'm eligible for/).check();
  const eligible = await openRoles("disciplines=ov.{hardware}&citizenship_required=eq.false&clearance_required=eq.false");
  expect(eligible).toBeLessThan(hardware); // the fixture's defence role needs citizenship, so the tick must change the count
  await expect(countLine(page)).toHaveText(picksMatch(eligible));
});

test("ticking eligible-only without picking an authorization still saves it", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `onboard-elig-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true });
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Skip", exact: true }).click();
  await heading(page, "Where you can work");
  await page.getByLabel(/Only show roles I'm eligible for/).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await heading(page, "Your top matches");
  const [profile] = await serviceGet(`profiles?select=feed_defaults&id=eq.${await userIdFor(email)}`);
  expect(profile.feed_defaults).toBe("eligible=1");
});

test("picks that match no role fall back to the top roles of the whole feed, with a note", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `onboard-wide-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true });
  // No fixture posting is tagged for that term, so the saved choice leaves the feed empty.
  await servicePatch(`profiles?id=eq.${await userIdFor(email)}`, { feed_defaults: "term=W2099" });
  await page.reload();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Skip", exact: true }).click();
  await heading(page, "Your top matches");
  await expect(page.getByText("No open roles match every choice you made yet")).toBeVisible();
  await expect(page.getByRole("list", { name: "Top matches" }).getByRole("listitem").first()).toBeVisible();
});

test("a citizen answer leaves the eligible-only filter off, and unticking it for a permit does too", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `onboard-work-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true });
  const userId = await userIdFor(email);
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Skip", exact: true }).click();
  await heading(page, "Where you can work");

  await page.getByLabel("Citizen", { exact: true }).check();
  await expect(page.getByLabel(/Only show roles I'm eligible for/)).not.toBeChecked();
  await page.getByLabel("Work permit (PGWP, open)").check();
  await expect(page.getByLabel(/Only show roles I'm eligible for/)).toBeChecked();
  await page.getByLabel(/Only show roles I'm eligible for/).uncheck();
  await page.getByRole("button", { name: "Continue" }).click();
  await heading(page, "Your top matches");

  const [profile] = await serviceGet(`profiles?select=feed_defaults&id=eq.${userId}`);
  expect(profile.feed_defaults).toBeNull();
  const [app] = await serviceGet(`application_profiles?select=work_auth&user_id=eq.${userId}`);
  expect(app.work_auth.Canada).toEqual({ basis: "Work permit (PGWP, open)" });
});

test("setup runs on a phone, every step can be skipped and Back keeps the answer", async ({ page }, info) => {
  test.skip(info.project.name === "desktop", "the phone pass");
  await signIn(page, `onboard-phone-${Date.now()}@test.local`, { stayOnOnboarding: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("Search", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByLabel("Search", { exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Try Pro free", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("heading", { name: "Applications" })).toBeVisible();
});

test("the welcome tour still shows once for an account that finished setup before it was stamped", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `onboard-tour-${Date.now()}@test.local`;
  await signIn(page, email);
  await servicePatch(`profiles?id=eq.${await userIdFor(email)}`, { toured_at: null });
  await page.goto("/home");
  const welcome = page.getByRole("dialog", { name: "Welcome to Trackr" });
  await expect(welcome).toBeVisible();
  await welcome.getByRole("button", { name: "Show me around" }).click();
  await expect(page.getByRole("dialog", { name: "Find" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("application answers save contact, work authorization and preferences", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const stamp = Date.now();
  await signIn(page, `onboard-${stamp}@test.local`);
  await page.goto("/settings/answers");
  await page.getByRole("link", { name: "Edit application answers" }).click();

  await expect(page.getByRole("heading", { name: "Contact", level: 1 })).toBeVisible();
  await page.getByLabel("Full name").fill(`Ada ${stamp}`);
  await page.getByLabel("Phone").fill("780-555-0100");
  await page.getByLabel("LinkedIn").fill("linkedin.com/in/ada");
  await page.getByLabel("City", { exact: true }).fill("Edmonton");
  await page.getByLabel("City", { exact: true }).press("Enter"); // Enter continues, like every step

  await expect(page.getByRole("heading", { name: "Work authorization", level: 1 })).toBeVisible();
  const canada = page.getByRole("group", { name: "Canada" });
  await canada.getByRole("group", { name: "Legally allowed to work?" }).getByRole("button", { name: "Yes" }).click();
  await canada.getByRole("group", { name: "Need visa sponsorship?" }).getByRole("button", { name: "No" }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Logistics", level: 1 })).toBeVisible();
  await page.getByLabel("Earliest start").fill("May 2027");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Self-identification", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "How we help", level: 1 })).toBeVisible();
  await expect(page.getByLabel(/Honest/)).toBeChecked();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page).toHaveURL(/\/settings\/answers$/);

  const [profile] = await serviceGet(`profiles?select=id,linkedin_url&full_name=eq.Ada%20${stamp}`);
  expect(profile.linkedin_url).toBe("https://linkedin.com/in/ada");
  const [app] = await serviceGet(`application_profiles?select=*&user_id=eq.${profile.id}`);
  expect(app.city).toBe("Edmonton");
  expect(app.work_auth.Canada).toEqual({ authorized: true, needs_sponsorship: false });
  expect(app.earliest_start).toBe("May 2027");
  expect(app.tailoring).toBe("honest");
  expect(app.onboarded_at).not.toBeNull();
});

test("the old ?answers=1 address still opens the application answers", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  await signIn(page, `onboard-old-link-${Date.now()}@test.local`);
  await page.goto("/onboarding?answers=1&next=/settings/answers");
  await expect(page).toHaveURL(/\/onboarding\/answers\?next=%2Fsettings%2Fanswers$/);
  await expect(page.getByRole("heading", { name: "Contact", level: 1 })).toBeVisible();
});

// TRL-98: setup offers a CSV import of existing applications beside the resume step.
test("setup imports a CSV of existing applications beside the resume step", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one pass is enough");
  const email = `onboard-csv-${Date.now()}@test.local`;
  await signIn(page, email, { stayOnOnboarding: true });
  await heading(page, "Start with your resume");
  const csv = "Company Name,Job Title,Stage,Date Applied\nShopify,Dev Intern,Phone Screen,2026-09-30\nRBC,Analyst Co-op,applied,2026-10-02\nBad,,applied,\n";
  await page.getByLabel("Applications CSV").setInputFiles({ name: "apps.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("Imported 2 applications. Skipped 1 row.")).toBeVisible();

  const rows = (await serviceGet(`applications?select=company_name,status&user_id=eq.${await userIdFor(email)}&order=company_name`)) as { company_name: string; status: string }[];
  expect(rows).toEqual([
    { company_name: "RBC", status: "applied" },
    { company_name: "Shopify", status: "interviewing" },
  ]);
});
