import { withSentryConfig } from "@sentry/nextjs/config";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Keep MCP and Stripe packages external in Next's webpack pass so OpenNext resolves their workerd shims (no Ajv new Function() or NodeHttpClient hangs).
  serverExternalPackages: ["@modelcontextprotocol/server", "mcp-handler", "stripe"],
  // Resume PDFs go through a server action (parseResumePdf caps them at 4 MB; Vercel's limit is 4.5 MB).
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  // shortcut: no enforced CSP yet (Stripe, Supabase, Sentry and inline theme script need a tuned policy); add one in report-only mode first.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

// Source maps upload only when SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT are set (CI/Vercel).
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  telemetry: false,
});
