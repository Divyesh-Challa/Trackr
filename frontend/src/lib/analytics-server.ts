import "server-only";
import type { EventName } from "@/lib/events";
import { POSTHOG_API_HOST } from "@/lib/posthog-relay";

/** What PostHog's cookieless mode hashes, with a daily salt, into the visitor id the same person's browser events get that day. */
export type Visitor = { ip: string; userAgent: string; host: string };

// posthog-js sends this distinct id in cookieless mode, and PostHog swaps it for the daily hash.
const COOKIELESS_DISTINCT_ID = "$posthog_cookieless";
const TIMEOUT_MS = 2_000;

/** The visitor behind a request, or null when Cloudflare's client IP, the user agent or the host is missing: cookieless mode drops an event without all three. */
export function visitorFrom(headers: Pick<Headers, "get">): Visitor | null {
  const ip = headers.get("cf-connecting-ip");
  const userAgent = headers.get("user-agent");
  const host = headers.get("host");
  return ip && userAgent && host ? { ip, userAgent, host } : null;
}

/**
 * Sends a server-written event to PostHog with no user id or email and no person profile, like the browser's
 * cookieless events. With the visitor's request it counts under that visitor's cookieless id for the day; without
 * one it is an anonymous event under a fresh id that links to nothing. Off until NEXT_PUBLIC_POSTHOG_KEY is set.
 * Never throws; failures are only logged.
 */
export async function captureServerEvent(
  name: EventName,
  props: Record<string, unknown>,
  visitor: Visitor | null,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!key) return;
  const properties = visitor
    ? {
        ...props,
        $process_person_profile: false,
        $cookieless_mode: true,
        $ip: visitor.ip,
        $raw_user_agent: visitor.userAgent,
        $host: visitor.host,
      }
    : // The request comes from the Worker, so its IP would place the event at a Cloudflare data center.
      { ...props, $process_person_profile: false, $geoip_disable: true };
  try {
    const res = await fetcher(`https://${POSTHOG_API_HOST}/i/v0/e/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        api_key: key,
        event: name,
        distinct_id: visitor ? COOKIELESS_DISTINCT_ID : crypto.randomUUID(),
        properties,
        timestamp: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.error(`captureServerEvent ${name} failed: HTTP ${res.status}`);
  } catch (e) {
    console.error(`captureServerEvent ${name} failed:`, e);
  }
}
