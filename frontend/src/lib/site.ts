// A host's own setting wins: SITE_URL set by hand, Netlify's URL (its primary domain), or Vercel's production domain.
// Production builds without one use the live domain: static routes such as robots.txt keep the value they were built
// with, and the Cloudflare Worker's SITE_URL is a runtime secret its build never sees. Dev and tests use localhost.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = (
  process.env.SITE_URL ??
  process.env.URL ??
  (host ? `https://${host}` : process.env.NODE_ENV === "production" ? "https://trackrjobs.ca" : "http://localhost:3000")
).replace(/\/$/, "");
