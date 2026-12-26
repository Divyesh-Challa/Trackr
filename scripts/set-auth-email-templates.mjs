#!/usr/bin/env node
// Pushes supabase/templates/*.html to a hosted project's Auth email templates, so sign-in emails carry {{ .Token }},
// and sets the resend interval and code lifetime the sign-in screen assumes. Run it after the site that types the code is deployed.
// Usage: SUPABASE_ACCESS_TOKEN=... node scripts/set-auth-email-templates.mjs <project-ref> [--dry-run]
// The token comes from the environment and is never printed.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ref = process.argv[2];
const dry = process.argv.includes("--dry-run");
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!ref || (!dry && !token)) {
  console.error("Usage: SUPABASE_ACCESS_TOKEN=... node scripts/set-auth-email-templates.mjs <project-ref> [--dry-run]");
  process.exit(1);
}

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "supabase", "templates");
const read = (f) => readFileSync(path.join(dir, f), "utf8");
const body = {
  mailer_subjects_magic_link: "Your Trackr sign-in code",
  mailer_templates_magic_link_content: read("magic_link.html"),
  mailer_subjects_confirmation: "Confirm your Trackr email",
  mailer_templates_confirmation_content: read("confirmation.html"),
  // Hosted projects wait 60 seconds per address by default; the screen's Resend unlocks after 30.
  smtp_max_frequency: 30,
  mailer_otp_exp: 3600,
};
for (const [k, v] of Object.entries(body)) if (k.endsWith("_content") && !v.includes("{{ .Token }}")) throw new Error(`${k} has no token or link`);

if (dry) {
  console.log(`Would PATCH ${Object.keys(body).length} fields on ${ref}: ${Object.keys(body).join(", ")}`);
  process.exit(0);
}
const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: "PATCH",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
console.log(res.ok ? "Templates updated." : `Failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
process.exit(res.ok ? 0 : 1);
