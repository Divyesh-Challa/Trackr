import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { renderDigest, unsubscribeToken, type DigestJob } from "@/lib/digest";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";
export const maxDuration = 60;

function authorized(req: NextRequest, secret: string) {
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Called daily by pg_cron (job `daily-digest`). Sends each opted-in user their new matches through Resend. */
export async function POST(req: NextRequest) {
  const { CRON_SECRET, RESEND_API_KEY, DIGEST_FROM } = process.env;
  if (!CRON_SECRET || !authorized(req, CRON_SECRET)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Not configured yet: leave every user's digest unclaimed.
  if (!RESEND_API_KEY || !DIGEST_FROM) return NextResponse.json({ skipped: "email not configured" }, { status: 503 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ skipped: "no service role key" }, { status: 503 });
  const { data, error } = await admin.rpc("digest_batch");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const emails = (data ?? []).map((row) => {
    const unsubscribeUrl = `${SITE_URL}/api/digest/unsubscribe?u=${row.user_id}&t=${unsubscribeToken(row.user_id, CRON_SECRET)}`;
    const { subject, html, text } = renderDigest({ name: row.full_name, jobs: row.jobs as DigestJob[], site: SITE_URL, unsubscribeUrl });
    return {
      from: DIGEST_FROM, to: [row.email], subject, html, text,
      headers: { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    };
  });

  let sent = 0;
  const failures: string[] = [];
  for (let i = 0; i < emails.length; i += 100) {
    const batch = emails.slice(i, i + 100);
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(batch),
    });
    if (res.ok) sent += batch.length;
    else failures.push(`${res.status} ${(await res.text()).slice(0, 200)}`);
  }
  return NextResponse.json({ users: emails.length, sent, failures }, { status: failures.length ? 502 : 200 });
}
