import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { Check } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { visitorFrom } from "@/lib/analytics-server";
import { getSubscription, logPricingView } from "@/lib/data/billing";
import { profileTimezone } from "@/lib/data/profiles";
import { formatDateIn } from "@/lib/application-lifecycle";
import { TRIAL_DAYS, billingConfigured, type Plan } from "@/lib/stripe";
import { FREE, PRO } from "@/lib/plans";
import { TRIAL_PRICE_LINE, TRIAL_VALUE_LINE, WATERLOO_EARNINGS_URL } from "@/lib/first-win";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pricing | Trackr" };

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ billing?: string; from?: string }> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: sub } = auth.user
    ? await getSubscription(supabase)
    : { data: null };
  const isPro = Boolean(sub && ["active", "trialing", "past_due"].includes(sub.status));
  const periodEnd = isPro && sub?.current_period_end
    ? formatDateIn(new Date(sub.current_period_end), (await profileTimezone(supabase)).data?.timezone, { month: "long", day: "numeric", year: "numeric" })
    : null;
  const enabled = billingConfigured();
  if (auth.user) {
    const { error } = await logPricingView(supabase, auth.user.id, params.from ?? "direct", visitorFrom(await headers()));
    if (error) console.error("pricing_view log failed", error.message);
  }

  const cta = (plan: Plan, label: string, primary: boolean) => {
    const cls = primary
      ? "w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50"
      : "w-full rounded-lg shadow-sm bg-surface px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50";
    if (!auth.user) return <Link href="/signup?next=/pricing" className={`${cls} block text-center`}>{label}</Link>;
    return (
      <form action="/api/billing/checkout" method="post">
        <input type="hidden" name="plan" value={plan} />
        <button type="submit" disabled={!enabled} className={cls}>{label}</button>
      </form>
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 py-8">
      <header className="text-center">
        <h1 className="font-display text-headline text-slate-900">Simple pricing</h1>
        <p className="mt-2 text-slate-600">The jobs feed and tracker are free. Pro adds AI tools and unlimited tracking.</p>
        {(params.billing === "unavailable" || !enabled) && (
          <p role="status" className="mx-auto mt-4 max-w-md rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800">
            Pro checkout isn&apos;t open yet. Everything in Free works today.
          </p>
        )}
        {params.billing === "error" && enabled && (
          <p role="alert" className="mx-auto mt-4 max-w-md rounded-xl bg-rose-50 px-4 py-2 text-sm text-rose-800">
            We couldn&apos;t reach our payment provider. Nothing was charged. Please try again in a few minutes.
          </p>
        )}
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby="free-plan" className="rounded-xl shadow-sm bg-surface p-6">
          <h2 id="free-plan" className="text-lg font-semibold text-slate-900">Free</h2>
          <p className="mt-1 font-display text-title text-slate-900">$0</p>
          <ul className="mt-5 space-y-2 text-sm text-slate-700">
            {FREE.map((f) => (
              <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />{f}</li>
            ))}
          </ul>
          {!auth.user && (
            <Link href="/signup?next=/board" className="mt-6 block rounded-lg shadow-sm px-4 py-2.5 text-center text-sm font-medium text-slate-800 hover:bg-slate-50">
              Start free
            </Link>
          )}
        </section>

        <section aria-labelledby="pro-plan" className="rounded-xl border-2 border-slate-950 bg-surface p-6">
          <h2 id="pro-plan" className="text-lg font-semibold text-slate-900">Pro</h2>
          {/* The term plan leads: it matches a co-op term. */}
          <p className="mt-1 font-display text-title text-slate-900">
            $7.25 <span className="text-base font-normal text-slate-500">CAD / mo · one co-op term</span>
          </p>
          <p className="text-sm text-slate-600">$29 CAD every 4 months, $80 CAD a year (three terms, about $6.67 a month), or $7.99 CAD month to month</p>
          <p className="mt-1 text-sm text-slate-600">
            {TRIAL_PRICE_LINE} {TRIAL_VALUE_LINE}{" "}
            <a href={WATERLOO_EARNINGS_URL} target="_blank" rel="noreferrer" className="underline underline-offset-2">See the figures</a>
          </p>
          <ul className="mt-5 space-y-2 text-sm text-slate-700">
            {PRO.map((f) => (
              <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />{f}</li>
            ))}
          </ul>
          <div className="mt-6 space-y-2">
            {isPro ? (
              <>
                <p className="text-sm text-emerald-700">
                  {sub?.status === "trialing" ? "You're on the free trial" : "You're on Pro"}
                  {sub && periodEnd
                    ? ` · ${sub.cancel_at_period_end ? "ends" : sub.status === "trialing" ? "first charge" : "renews"} ${periodEnd}`
                    : ""}
                </p>
                <form action="/api/billing/portal" method="post">
                  <button type="submit" className="w-full rounded-lg shadow-sm bg-surface px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50">
                    Manage billing
                  </button>
                </form>
              </>
            ) : (
              <>
                {cta("term", `Start ${TRIAL_DAYS}-day free trial · 4-month term`, true)}
                {cta("year", `Start ${TRIAL_DAYS}-day free trial · year ($80)`, false)}
                {cta("monthly", `Start ${TRIAL_DAYS}-day free trial · monthly`, false)}
              </>
            )}
          </div>
          <p className="mt-4 text-xs text-slate-500">
            {TRIAL_DAYS} days free, then billed automatically unless you cancel before the trial ends (we&apos;ll email
            you first). One trial per account. Cancel anytime. Full refund within 14 days of your first payment. See the <Link href="/terms" className="underline">terms</Link>.
          </p>
        </section>
      </div>
    </div>
  );
}
