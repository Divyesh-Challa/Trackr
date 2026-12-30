import posthog from "posthog-js";
import { POSTHOG_RELAY_PATH } from "@/lib/posthog-relay";

let started = false;

/** Starts PostHog in cookieless mode: no cookies or storage, no person profiles, no replay, no identify. Off until NEXT_PUBLIC_POSTHOG_KEY is set. */
export function initAnalytics(): void {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (started || !key || typeof window === "undefined") return;
  started = true;
  posthog.init(key, {
    api_host: POSTHOG_RELAY_PATH,
    ui_host: "https://us.posthog.com",
    cookieless_mode: "always",
    person_profiles: "never",
    disable_session_recording: true,
    autocapture: false,
    capture_pageview: "history_change",
    capture_pageleave: true,
  });
}

/** Sends a product event. Never carries a user id or email; callers pass only the typed props. */
export function captureEvent(name: string, props: Record<string, unknown>): void {
  if (!started) return;
  try {
    posthog.capture(name, props);
  } catch (e) {
    console.error(`captureEvent ${name} failed:`, e);
  }
}
