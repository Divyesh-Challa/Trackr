// Instant alerts: grouping claimed postings into notifications and sending Web Push via _shared/webpush.ts.
// Matches ingest/alerts.py: without VAPID keys nothing is claimed or sent.

import { sendPush, type VapidKeys } from "../webpush.ts";
import type { AlertRow, RunStats } from "./store.ts";

// Several matches in one run become a single summary, so a busy morning isn't a burst of buzzes.
export const MAX_SINGLE = 2;

export interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface Payload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

interface ClaimedRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  job_id: string | number;
  title: string;
  company_name: string;
  place: string;
}

/** (subscription, payload) pairs: one per posting, or one summary per device past MAX_SINGLE. */
export function notifications(rows: ClaimedRow[]): [Subscription, Payload][] {
  const byDevice = new Map<string, ClaimedRow[]>();
  for (const r of rows) {
    const list = byDevice.get(r.endpoint);
    if (list) list.push(r);
    else byDevice.set(r.endpoint, [r]);
  }
  const out: [Subscription, Payload][] = [];
  for (const [endpoint, jobs] of byDevice) {
    const sub = { endpoint, keys: { p256dh: jobs[0].p256dh, auth: jobs[0].auth } };
    if (jobs.length <= MAX_SINGLE) {
      for (const j of jobs) {
        out.push([sub, {
          title: `${j.company_name} · ${j.title}`,
          body: `Just posted · ${j.place}`,
          url: `/discover/${j.job_id}`,
          tag: String(j.job_id),
        }]);
      }
    } else {
      const names = [...new Set(jobs.map((j) => j.company_name))].join(", ");
      out.push([sub, {
        title: `${jobs.length} new postings match you`,
        body: [...names].slice(0, 120).join(""),
        url: "/discover?sort=recent",
        tag: "trackr-batch",
      }]);
    }
  }
  return out;
}

export interface AlertStore {
  claimAlerts(): Promise<AlertRow[]>;
  dropPush(endpoint: string): Promise<void>;
}

export interface SendAlertsOptions {
  /** Override VAPID keys (null disables sending). Default: read from Deno.env. */
  keys?: VapidKeys | null;
  /** Override push transport for tests. Default: sendPush from _shared/webpush.ts. */
  push?: typeof sendPush;
  log?: (msg: string) => void;
}

/** Read VAPID keys from Edge Function secrets. Returns null when either key is unset. */
export function vapidKeysFromEnv(): VapidKeys | null {
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!publicKey || !privateKey) return null;
  const subject = (Deno.env.get("SITE_URL") ?? "https://trackr-portal.vercel.app").replace(/\/+$/, "");
  return { publicKey, privateKey, subject };
}

/** Claim matching postings and send Web Push notifications, dropping expired (404/410) subscriptions. */
export async function sendAlerts(store: AlertStore, opts: SendAlertsOptions = {}): Promise<RunStats> {
  const keys = opts.keys !== undefined ? opts.keys : vapidKeysFromEnv();
  if (!keys) return { skipped: "no VAPID keys" };
  const push = opts.push ?? sendPush;
  const log = opts.log ?? ((msg: string) => console.warn(msg));
  const stats = { sent: 0, dropped: 0, failed: 0 };
  const dropped = new Set<string>();
  for (const [sub, payload] of notifications(await store.claimAlerts())) {
    if (dropped.has(sub.endpoint)) continue;
    try {
      const status = await push(
        { endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
        payload,
        keys,
      );
      if (status === 404 || status === 410) {
        await store.dropPush(sub.endpoint);
        dropped.add(sub.endpoint);
        stats.dropped++;
      } else if (status >= 200 && status < 300) {
        stats.sent++;
      } else {
        stats.failed++;
        log(`push failed: ${status}`);
      }
    } catch (err) {
      stats.failed++;
      log(`push failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return stats;
}
