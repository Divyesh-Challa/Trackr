import { afterEach, describe, expect, it, vi } from "vitest";

// Bug: the Cloudflare build ran with no host-set site address, so the robots.txt it baked
// pointed crawlers at http://localhost:3000/sitemap.xml instead of the live sitemap.
describe("robots.txt from a production build", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("names the trackrjobs.ca sitemap when no host sets SITE_URL, URL or a Vercel domain", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SITE_URL", undefined);
    vi.stubEnv("URL", undefined);
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", undefined);

    const { default: robots } = await import("@/app/robots");

    expect(robots().sitemap).toBe("https://trackrjobs.ca/sitemap.xml");
  });
});
