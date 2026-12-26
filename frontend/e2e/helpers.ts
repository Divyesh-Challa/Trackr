import { expect, type Page } from "@playwright/test";

export const SUPABASE_URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

const mailFor = async (email: string) => {
  const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
  const { messages = [] } = (await res.json()) as { messages?: { ID: string }[] };
  return messages;
};

/** How many messages Mailpit holds for an address, taken before asking for a code so an older code is never read. */
export const mailCount = async (email: string) => (await mailFor(email)).length;

/** The newest 6-digit code Mailpit holds for an address, once a message beyond `before` has arrived. */
export async function readCode(email: string, before = 0): Promise<string> {
  let code = "";
  await expect
    .poll(async () => {
      const messages = await mailFor(email);
      if (messages.length <= before) return "";
      const msg = await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json();
      code = (msg.Text.match(/\b(\d{6})\b/) ?? [])[1] ?? "";
      return code;
    }, { timeout: 15_000 })
    .not.toBe("");
  return code;
}

/** Requests an emailed code from the sign-up or log-in screen and reads it from Mailpit. */
export async function requestCode(page: Page, email: string): Promise<string> {
  const before = await mailCount(email);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  return readCode(email, before);
}

/**
 * Signs in through the real email-code flow, reading the code from local Mailpit.
 * New accounts land on onboarding first; that's skipped unless `stayOnOnboarding` is set.
 */
export async function signIn(
  page: Page,
  email: string,
  { stayOnOnboarding = false, tour = false, variant = "control" }: { stayOnOnboarding?: boolean; tour?: boolean; variant?: "control" | "first_win" } = {}
) {
  await page.goto("/signup?next=/board");
  const code = await requestCode(page, email);
  await page.getByLabel("Digit 1").fill(code);

  await expect(page).toHaveURL(/\/onboarding/);
  // The welcome tour shows once; every spec but the tour's own marks it seen so it can't cover the page.
  if (!tour) await servicePatch(`profiles?id=eq.${await userIdFor(email)}`, { toured_at: new Date().toISOString() });
  if (stayOnOnboarding) {
    // onboarding_first_win is seeded at 50%, so a test that stays on onboarding pins its variant with a per-user override.
    await servicePost("feature_flag_overrides", { key: "onboarding_first_win", user_id: await userIdFor(email), enabled: variant === "first_win" });
    await page.reload();
    return;
  }
  await page.getByRole("button", { name: "Skip setup for now" }).click();
  await expect(page.getByRole("heading", { name: "Applications" })).toBeVisible();
}

export async function serviceGet(path: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Set SUPABASE_SERVICE_ROLE_KEY (from `supabase status`) to run e2e tests");
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

export const column = (page: Page, title: string) =>
  page.locator("section", { has: page.getByRole("heading", { name: new RegExp(`^${title}`) }) });

export async function servicePost(path: string, body: unknown) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Set SUPABASE_SERVICE_ROLE_KEY (from `supabase status`) to run e2e tests");
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

/** Creates a confirmed account with no emailed code outstanding, standing in for someone who signed up earlier. */
export async function createUser(email: string, password?: string): Promise<void> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Set SUPABASE_SERVICE_ROLE_KEY (from `supabase status`) to run e2e tests");
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, email_confirm: true, ...(password ? { password } : {}) }),
  });
  if (!res.ok) throw new Error(`create ${email}: ${res.status} ${await res.text()}`);
}

/** The auth user id for an email; tests run in parallel, so "newest profile" can be someone else's. */
export async function userIdFor(email: string): Promise<string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Set SUPABASE_SERVICE_ROLE_KEY (from `supabase status`) to run e2e tests");
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?per_page=1000`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`admin/users: ${res.status} ${await res.text()}`);
  const { users } = (await res.json()) as { users: { id: string; email: string }[] };
  const user = users.find((u) => u.email === email);
  if (!user) throw new Error(`No user ${email}`);
  return user.id;
}

export async function servicePatch(path: string, body: unknown) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Set SUPABASE_SERVICE_ROLE_KEY (from `supabase status`) to run e2e tests");
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: "PATCH",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
}
