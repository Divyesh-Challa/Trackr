import * as Sentry from "@sentry/nextjs/cloudflare";
import openNextWorker from "./.open-next/worker.js";
import { isRelayRequest, relayToPostHog } from "./src/lib/posthog-relay";

export { BucketCachePurge, DOQueueHandler, DOShardedTagCache } from "./.open-next/worker.js";

interface WorkerEnv {
  NEXT_PUBLIC_SENTRY_DSN?: string;
  [key: string]: unknown;
}

const app = {
  ...openNextWorker,
  fetch(request: Request, env: Record<string, unknown>, ctx: unknown): Promise<Response> {
    if (isRelayRequest(new URL(request.url))) return relayToPostHog(request);
    return openNextWorker.fetch(request, env, ctx);
  },
};

export default Sentry.withSentry<WorkerEnv>(
  (env) => ({
    // Must also be set as a Worker runtime variable: build-only NEXT_PUBLIC_* vars never reach env here.
    dsn: env.NEXT_PUBLIC_SENTRY_DSN,
    enabled: Boolean(env.NEXT_PUBLIC_SENTRY_DSN),
    // Matches sentry.server.config.ts: never collect user details, cookies, headers or request bodies (see /privacy).
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [] },
    tracesSampleRate: 0.1,
  }),
  app,
);
