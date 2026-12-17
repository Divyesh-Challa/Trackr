import { defineConfig, devices } from "@playwright/test";

// Runs against the local Supabase stack (`make db-start`, `make ingest`) and `next dev`.
// Locally it uses the installed Google Chrome; CI installs Playwright's Chromium.
const channel = process.env.CI ? undefined : "chrome";
// The evidence and visual projects (e2e/evidence.spec.ts) only exist when EVIDENCE=1, so a plain
// `npx playwright test` never runs them. Baselines live in e2e/__screenshots__ and are made in CI.
const evidence = process.env.EVIDENCE === "1";
// The demos project (e2e/demos.spec.ts, `npm run demos`) only exists when DEMOS=1, for the same reason.
const demos = process.env.DEMOS === "1";
const evidenceUse = { ...devices["Desktop Chrome"], channel, viewport: { width: 1280, height: 800 } };
export default defineConfig({
  testDir: "e2e",
  snapshotPathTemplate: "{testDir}/__screenshots__/{arg}{ext}",
  timeout: 60_000,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  webServer: {
    // CI tests the production build; locally the dev server is quicker to iterate with.
    command: process.env.CI ? "npm run start" : "npm run dev",
    url: "http://localhost:3000/login",
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: demos
    ? [
        // The spec makes its own 432x768 @2.5x (1080x1920) contexts, so no viewport is set here.
        { name: "demos", testMatch: /demos\.spec\.ts/, use: { ...devices["Desktop Chrome"], channel } },
      ]
    : evidence
    ? [
        { name: "evidence", testMatch: /evidence\.spec\.ts/, use: evidenceUse },
        { name: "visual", testMatch: /evidence\.spec\.ts/, use: evidenceUse },
      ]
    : [
        { name: "desktop", testIgnore: /(evidence|demos)\.spec\.ts/, use: { ...devices["Desktop Chrome"], channel, viewport: { width: 1600, height: 1000 } } },
        { name: "mobile", testIgnore: /(evidence|demos)\.spec\.ts/, use: { ...devices["Pixel 7"], channel, viewport: { width: 375, height: 800 } } },
      ],
});
