// Monitors (E3): pg_cron job `monitor` calls this every 5 minutes. monitor_tick() evaluates every check
// and returns new breaches, re-pages and resolutions; this pushes them to every device of each user with
// an `ops_pager` flag override.
//
// Secrets: INGEST_CRON_SECRET (auth, shared with the ingest functions), VAPID_PUBLIC_KEY and
// VAPID_PRIVATE_KEY (the same pair as NEXT_PUBLIC_VAPID_PUBLIC_KEY / the ingest's VAPID_PRIVATE_KEY),
// SITE_URL (VAPID subject). Without the VAPID keys, incidents are still recorded and pages are logged.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { cronAuthorized } from "../_shared/cron-auth.ts";
import { sendPush } from "../_shared/webpush.ts";
import { notifications, type Page } from "./pages.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  if (!(await cronAuthorized(req))) return new Response("unauthorized", { status: 401 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: pages, error } = await db.rpc("monitor_tick");
  if (error) {
    console.error("monitor_tick failed", error.message);
    return new Response("tick failed", { status: 500 });
  }
  const list = (pages ?? []) as Page[];
  if (list.length === 0) return new Response("quiet", { status: 200 });
  console.log(JSON.stringify({ pages: list }));

  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!publicKey || !privateKey) {
    console.warn("pages not sent: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY unset");
    return new Response("no vapid keys", { status: 200 });
  }
  const { data: subs, error: subsError } = await db.rpc("monitor_pager_subscriptions");
  if (subsError) {
    console.error("monitor_pager_subscriptions failed", subsError.message);
    return new Response("no subscribers", { status: 500 });
  }
  if (!subs?.length) {
    console.warn("pages not sent: no device has an ops_pager override");
    return new Response("no subscribers", { status: 200 });
  }

  const keys = { publicKey, privateKey, subject: Deno.env.get("SITE_URL") ?? "https://trackr-portal.vercel.app" };
  const stats = { sent: 0, dropped: 0, failed: 0 };
  for (const sub of subs) {
    for (const n of notifications(list)) {
      try {
        const status = await sendPush(sub, n, keys);
        if (status === 404 || status === 410) {
          await db.rpc("ingest_drop_push", { p_endpoint: sub.endpoint });
          stats.dropped++;
          break;
        }
        if (status >= 200 && status < 300) stats.sent++;
        else {
          stats.failed++;
          console.warn("push failed", status);
        }
      } catch (e) {
        stats.failed++;
        console.warn("push failed", (e as Error).message);
      }
    }
  }
  console.log(JSON.stringify(stats));
  return new Response(JSON.stringify(stats), { status: 200, headers: { "Content-Type": "application/json" } });
});
