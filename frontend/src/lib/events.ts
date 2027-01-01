import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/client";
import { captureEvent } from "@/lib/analytics";

export type InviteMoment = "offer" | "first_applied" | "upgraded" | "more_menu";

export type EventProps = {
  alert_delivered: { job_id: string };
  alert_opened: { job_id: string };
  apply_click: { job_id: string; ats_host: string | null };
  trial_card_step: { step: string };
  trial_card_abandoned: { step?: string };
  watch_set: { company?: string };
  onboarding_step: { step: string; variant: string };
  /** What the student got out of setup, so a setup can be judged by what happens after it and not only by whether it was finished. */
  onboarding_done: { variant: string; roles_saved: number; tailored: boolean; resume: boolean; digest: boolean };
  first_save: { source: string };
  pricing_view: { from: string };
  checkout_start: { plan: string };
  invite_shown: { where: InviteMoment };
  invite_copied: { where: InviteMoment };
  /** `kind` is the card made; `method` how it left the browser; the company is never logged, only whether it was included. */
  share_created: { kind: "offer" | "season"; method: "share" | "download"; company_included: boolean };
  survey_answered: Record<string, never>;
  survey_dismissed: Record<string, never>;
  heard_prompt_dismissed: Record<string, never>;
  /** Written only by the Stripe webhook, never by the browser. */
  trial_started: { subscription_id: string };
  trial_converted: { subscription_id: string };
  subscription_canceled: { subscription_id: string };
};
export type EventName = keyof EventProps;

/** Records an event for the signed-in user, and sends the same typed event to PostHog without any user id. Never throws; failures are only logged. */
export async function logEvent<N extends EventName>(db: SupabaseClient<Database>, name: N, props: EventProps[N]): Promise<void> {
  captureEvent(name, props);
  try {
    const { data } = await db.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) return;
    const { error } = await db.from("events").insert({ user_id: userId, name, props });
    if (error) console.error(`logEvent ${name} failed:`, error.message);
  } catch (e) {
    console.error(`logEvent ${name} failed:`, e);
  }
}

export function atsHost(jobUrl: string): string | null {
  try {
    return new URL(jobUrl).hostname;
  } catch {
    return null;
  }
}

/** Fire-and-forget from a click handler: does not delay the link opening. */
export function logApplyClick(job: { id: string; job_url: string }): void {
  void logEvent(createClient(), "apply_click", { job_id: job.id, ats_host: atsHost(job.job_url) });
}
