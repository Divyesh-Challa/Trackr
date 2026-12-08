import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { validUnsubscribe } from "@/lib/digest";

export const runtime = "nodejs";

async function unsubscribe(req: NextRequest) {
  const u = req.nextUrl.searchParams.get("u") ?? "";
  const t = req.nextUrl.searchParams.get("t") ?? "";
  const secret = process.env.CRON_SECRET;
  if (!secret || !/^[0-9a-f-]{36}$/.test(u) || !validUnsubscribe(u, t, secret)) return false;
  const admin = createAdminClient();
  if (!admin) return false;
  const { error } = await admin.rpc("digest_unsubscribe", { p_user: u });
  return !error;
}

const page = (body: string, status: number) =>
  new NextResponse(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Trackr digest</title>
<body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:64px auto;padding:0 16px;color:#1c1b19">${body}</body>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );

// The link in the email.
export async function GET(req: NextRequest) {
  return (await unsubscribe(req))
    ? page(`<h1 style="font-size:22px">You're unsubscribed</h1><p>You won't get the daily digest any more. You can turn it back on in your <a href="/settings/alerts">Trackr settings</a>.</p>`, 200)
    : page(`<h1 style="font-size:22px">That link didn't work</h1><p>Turn the digest off in your <a href="/settings/alerts">Trackr settings</a> instead.</p>`, 400);
}

// One-click unsubscribe from the mail app (RFC 8058).
export async function POST(req: NextRequest) {
  return new NextResponse(null, { status: (await unsubscribe(req)) ? 200 : 400 });
}
