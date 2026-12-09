// SITE_URL is set by hand on the host; Netlify sets URL to the primary domain; Vercel sets its production domain.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = (
  process.env.SITE_URL ??
  process.env.URL ??
  (host ? `https://${host}` : "http://localhost:3000")
).replace(/\/$/, "");
