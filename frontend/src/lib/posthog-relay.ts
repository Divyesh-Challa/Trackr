/** First-party path the browser sends PostHog traffic to; the Worker forwards it. Keep the name unremarkable so blockers don't match it. */
export const POSTHOG_RELAY_PATH = "/rx";

export const POSTHOG_API_HOST = "us.i.posthog.com";
const ASSET_HOST = "us-assets.i.posthog.com";

export function isRelayRequest(url: URL): boolean {
  return url.pathname === POSTHOG_RELAY_PATH || url.pathname.startsWith(`${POSTHOG_RELAY_PATH}/`);
}

/** Forwards a relay request to PostHog US without cookies, passing the client IP so cookieless mode can derive its daily hash and geography. */
export async function relayToPostHog(request: Request, fetcher: typeof fetch = fetch): Promise<Response> {
  const url = new URL(request.url);
  const rest = url.pathname.slice(POSTHOG_RELAY_PATH.length) || "/";
  const host = rest.startsWith("/static/") ? ASSET_HOST : POSTHOG_API_HOST;
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  headers.set("host", host);
  const ip = request.headers.get("cf-connecting-ip");
  if (ip) headers.set("x-forwarded-for", ip);
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const upstream = await fetcher(`https://${host}${rest}${url.search}`, {
    method: request.method,
    headers,
    body: hasBody ? request.body : undefined,
    redirect: "manual",
  });
  const out = new Response(upstream.body, upstream);
  out.headers.delete("set-cookie");
  return out;
}
