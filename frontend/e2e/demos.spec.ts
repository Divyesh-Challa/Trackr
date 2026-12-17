import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { ffmpegArgs, fillDeep, posterArgs, validateScripts, type Action, type DemoScript } from "./demos/demo-script";
import { OVERLAY_SCRIPT } from "./demos/overlay";
import { serviceGet, servicePost, signIn, userIdFor, SUPABASE_URL } from "./helpers";

/**
 * Demo recorder. Not part of the normal e2e run: the `demos` project in playwright.config.ts only
 * exists when DEMOS=1 (`npm run demos`). Each script in e2e/demos/scripts.json is one test that
 * signs in to a throwaway local account, plays its beats on a 432x768 phone viewport at 2.5x
 * (1080x1920) with captions drawn on the page, and ffmpeg turns the take into demo-videos/<id>.mp4
 * plus a poster. It only drives the local stack and never posts anywhere.
 */

// The local service key comes from the running stack unless the caller already set it.
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  const env = execFileSync("supabase", ["status", "-o", "env"], { stdio: ["ignore", "pipe", "ignore"] }).toString();
  process.env.SUPABASE_SERVICE_ROLE_KEY = env.match(/^SERVICE_ROLE_KEY="?([^"\n]+)"?/m)?.[1];
}

const SCRIPTS =validateScripts(JSON.parse(readFileSync(path.join(__dirname, "demos", "scripts.json"), "utf8")));
const OUT = path.join(__dirname, "..", "demo-videos");
const VIEWPORT = { width: 432, height: 768 };

type Tokens = Record<string, string | number>;

async function count(query: string): Promise<number> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${query}`, { method: "HEAD", headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: "count=exact" } });
  return Number(res.headers.get("content-range")?.split("/")[1] ?? 0);
}

/** Numbers the captions quote, read from the local feed so a caption never claims what the screen doesn't show. */
async function tokens(): Promise<Tokens> {
  const open = await count("jobs?select=id&is_active=eq.true");
  const paid = await count("jobs?select=id&is_active=eq.true&salary_min=not.is.null");
  const waterloo = await count("jobs?select=id&is_active=eq.true&city=eq.Waterloo&job_type=eq.coop");
  const [job] = (await serviceGet("jobs?select=id&is_active=eq.true&order=first_seen_at.desc&limit=1")) as { id: string }[];
  const index = (await servicePost("rpc/company_index", {})) as { open_count: number }[];
  const [top] = (await servicePost("rpc/hiring_now", { p_limit: 1 })) as { name: string; new_week: number }[];
  if (!open || !job || !top) throw new Error("The local feed is empty. Run `make ingest` first.");
  return {
    open_roles: open.toLocaleString("en-CA"),
    companies_hiring: index.filter((c) => c.open_count > 0).length.toLocaleString("en-CA"),
    pay_share: Math.round((paid / open) * 100),
    waterloo_roles: waterloo,
    job_id: job.id,
    top_company: top.name,
    top_company_new_week: top.new_week,
  };
}

const STAGES = [
  ["Acme Corp", "Backend Intern", "applied"],
  ["Northwind", "Data Co-op", "interviewing"],
  ["Globex", "ML Intern", "wishlist"],
  ["Initech", "SWE Co-op", "applied"],
  ["Umbrella", "DevOps Intern", "wishlist"],
  ["Hooli", "Frontend Intern", "applied"],
] as const;

/**
 * A throwaway signed-in session, made outside the recording so the video starts on the product.
 * It also visits every page the script opens: a cold `next dev` compiles each route on first
 * visit, which would otherwise show as a blank wait in the take.
 */
async function session(browser: Browser, baseURL: string, seed: DemoScript["seed"], warm: string[]) {
  // Signing in uses the desktop layout the shared helper is written for; only the recording is a phone.
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  let email = "";
  for (let attempt = 1; ; attempt++) {
    email = `demo-${Date.now()}@test.local`;
    try {
      await signIn(page, email, { stayOnOnboarding: true });
      break;
    } catch (error) {
      // The sign-in helper waits 5 s for the first request, which a busy local stack can miss.
      if (attempt === 3) throw error;
    }
  }
  await page.getByRole("button", { name: "Skip setup for now" }).click();
  await expect(page.getByRole("heading", { name: "Applications" })).toBeVisible({ timeout: 120_000 });
  if (seed === "board") {
    const user_id = await userIdFor(email);
    for (const [company_name, role_title, status] of STAGES) {
      await servicePost("applications", { user_id, company_name, role_title, status, applied_at: status === "wishlist" ? null : "2026-11-20", location: "Toronto, ON" });
    }
  }
  for (const path of warm) {
    await page.goto(path, { timeout: 120_000 });
    await page.waitForLoadState("networkidle").catch(() => {});
  }
  const state = await context.storageState();
  await context.close();
  return state;
}

function sheetHtml({ title, headers, rows }: Extract<Action, { sheet: unknown }>["sheet"]) {
  const cell = (t: string, h = false) => `<${h ? "th" : "td"} style="border:1px solid #cbd5e1;padding:10px 8px;text-align:left;${h ? "background:#e2e8f0;" : ""}">${t || "&nbsp;"}</${h ? "th" : "td"}>`;
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html{background:#fff}</style><body style="margin:0;min-height:100vh;font:15px -apple-system,Segoe UI,sans-serif;background:#fff;color:#0f172a">
    <div style="background:#15803d;color:#fff;padding:16px;font-weight:600;margin-top:96px">${title}</div>
    <table style="border-collapse:collapse;width:100%;margin-top:24px">${`<tr>${headers.map((h) => cell(h, true)).join("")}</tr>`}${rows.map((r) => `<tr>${r.map((c) => cell(c)).join("")}</tr>`).join("")}</table></body>`;
}

async function perform(page: Page, action: Action) {
  if ("goto" in action) {
    await page.goto(action.goto);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.evaluate(() => document.fonts.ready);
  } else if ("click" in action) {
    const c = action.click;
    const target = c.text
      ? page.getByText(c.text).nth(c.nth ?? 0)
      : page.getByRole(c.role as Parameters<Page["getByRole"]>[0], { name: c.name }).nth(c.nth ?? 0);
    await target.scrollIntoViewIfNeeded();
    await target.click();
  } else if ("scroll" in action) {
    await page.evaluate(
      ({ by, ms }) =>
        new Promise<void>((done) => {
          const from = window.scrollY;
          const start = performance.now();
          const step = (now: number) => {
            const t = Math.min(1, (now - start) / ms);
            window.scrollTo(0, from + by * (t * t * (3 - 2 * t)));
            t < 1 ? requestAnimationFrame(step) : done();
          };
          requestAnimationFrame(step);
        }),
      { by: action.scroll.by, ms: action.scroll.ms ?? 1800 },
    );
  } else if ("type" in action) {
    const box = page.getByRole("textbox", { name: action.type.label, exact: true });
    await box.scrollIntoViewIfNeeded();
    await box.click();
    await box.pressSequentially(action.type.text, { delay: 28 });
  } else if ("wait" in action) {
    await page.waitForTimeout(action.wait);
  } else if ("waitFor" in action) {
    await page.getByText(action.waitFor).first().waitFor({ timeout: 60_000 });
  } else if ("sheet" in action) {
    // A served page on the app's own origin, not about:blank: it keeps the phone viewport and the caption state.
    await page.route("**/__demo-sheet", (route) => route.fulfill({ contentType: "text/html", body: sheetHtml(action.sheet) }));
    await page.goto("/__demo-sheet");
    await page.waitForTimeout(400);
  } else if ("inject" in action) {
    await page.locator(action.inject.into).evaluate((el, html) => el.insertAdjacentHTML("beforeend", html), action.inject.html);
  }
}

for (const script of SCRIPTS) {
  test(`demo-${script.id}`, async ({ browser, baseURL }, info) => {
    test.skip(info.project.name !== "demos");
    test.setTimeout(420_000);
    const t = await tokens();
    const s = fillDeep(script, t);
    const warm = s.beats.flatMap((b) => (b.do ?? []).flatMap((a) => ("goto" in a ? [a.goto] : [])));
    const state = s.seed === "none" ? undefined : await session(browser, baseURL!, s.seed, warm);

    const rawDir = info.outputPath("raw");
    rmSync(rawDir, { recursive: true, force: true });
    const context = await browser.newContext({
      baseURL,
      storageState: state,
      viewport: VIEWPORT,
      deviceScaleFactor: 2.5,
      isMobile: true,
      hasTouch: true,
      // Chromium's screencast ignores deviceScaleFactor and pads a larger size with grey instead of
      // scaling, so it records at CSS size and ffmpeg scales the take to 1080x1920.
      recordVideo: { dir: rawDir, size: VIEWPORT },
    });
    await context.addInitScript(OVERLAY_SCRIPT);
    const page = await context.newPage();
    const video = page.video()!;
    const recordingStart = Date.now();

    // The blank page and the first load are trimmed: the take starts when the first beat's page is ready.
    let firstBeatAt = 0;
    for (const [i, beat] of s.beats.entries()) {
      for (const action of beat.do ?? []) await perform(page, action);
      if (i === 0) firstBeatAt = Date.now();
      if (i === 0) await page.evaluate((hook) => (window as unknown as { __demoSet: (p: object) => void }).__demoSet({ hook }), s.hook);
      if (beat.caption !== undefined) await page.evaluate((caption) => (window as unknown as { __demoSet: (p: object) => void }).__demoSet({ caption }), beat.caption);
      if (i === 0) setTimeout(() => page.evaluate(() => (window as unknown as { __demoSet: (p: object) => void }).__demoSet({ hook: "" })).catch(() => {}), s.hookMs ?? 3000);
      await page.waitForTimeout(beat.hold);
    }
    const endAt = Date.now();
    await context.close();

    mkdirSync(OUT, { recursive: true });
    const raw = path.join(OUT, `${s.id}.webm`);
    renameSync(await video.path(), raw);
    const mp4 = path.join(OUT, `${s.id}.mp4`);
    const startSeconds = Math.max(0, (firstBeatAt - recordingStart) / 1000 - 0.15);
    execFileSync("ffmpeg", ffmpegArgs(raw, mp4, startSeconds, (endAt - firstBeatAt) / 1000 + 0.15), { stdio: "ignore" });
    execFileSync("ffmpeg", posterArgs(mp4, path.join(OUT, `${s.id}.jpg`)), { stdio: "ignore" });
    rmSync(raw);

    const seconds = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp4]).toString());
    expect(seconds).toBeGreaterThan(5);
    expect(seconds).toBeLessThanOrEqual(30);
  });
}
