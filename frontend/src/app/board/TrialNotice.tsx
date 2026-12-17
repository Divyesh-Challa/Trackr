import { createClient } from "@/lib/supabase/server";
import { getSubscription } from "@/lib/data/billing";
import { profileTimezone } from "@/lib/data/profiles";
import { formatDateIn } from "@/lib/application-lifecycle";
import { PLANS } from "@/lib/stripe";

const NOTICE_DAYS = 2;

/** Tells a trialing user, in the last days of the trial, when and how much they'll be charged. */
export default async function TrialNotice() {
  const supabase = await createClient();
  const { data: sub } = await getSubscription(supabase);
  if (sub?.status !== "trialing" || sub.cancel_at_period_end || !sub.current_period_end) return null;
  const ends = new Date(sub.current_period_end);
  const msLeft = ends.getTime() - Date.now();
  if (msLeft > NOTICE_DAYS * 86_400_000 || msLeft < 0) return null;

  const { data: profile } = await profileTimezone(supabase);
  const endDay = formatDateIn(ends, profile?.timezone, { weekday: "long", month: "long", day: "numeric" });
  const plan = Object.values(PLANS).find((p) => p.lookupKey === sub.price_lookup_key);
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p>
        Your free trial ends {endDay}.
        {plan ? ` Your card will then be charged ${plan.label}` : " Your card will then be charged"} unless you cancel.
      </p>
      <form action="/api/billing/portal" method="post">
        <button type="submit" className="rounded-lg border border-amber-300 px-3 py-1.5 font-medium hover:bg-amber-100">
          Manage billing
        </button>
      </form>
    </div>
  );
}
