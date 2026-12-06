import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { TRIAL_DAYS, billingConfigured } from "@/lib/stripe";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pricing | Trackr" };

const FREE = [
  "The full Canadian internship, co-op & new grad feed",
  "Up to 50 active applications",
  "Deadlines, follow-ups, contacts and notes",
  "CSV import and export",
  "Instant alerts for your first 3 matching postings each day",
  "One AI apply kit and 5 Scout messages a month",
];
const PRO = [
  "Everything in Free",
  "Unlimited applications",
  "AI resume tailoring, cover letters, screener answers, job match and interview practice",
  "Instant alerts for every matching posting, the moment it goes live",
];

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ billing?: string }> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: sub } = auth.user
    ? await supabase.from("subscriptions").select("status, price_lookup_key, current_period_end, cancel_at_period_end").maybeSingle()
    : { data: null };
  const isPro = Boolean(sub && ["active", "trialing", "past_due"].includes(sub.status));
  const enabled = billingConfigured();

  const cta = (plan: "monthly" | "term", label: string, primary: boolean) => {
    const cls = primary
      ? "w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50"
      : "w-full rounded-lg border border-slate-300 bg-surface px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50";
    if (!auth.user) return <Link href="/login?next=/pricing" className={`${cls} block text-center`}>{label}</Link>;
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
        <h1 className="text-4xl font-semibold tracking-tight text-slate-900">Simple pricing</h1>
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
        <section aria-labelledby="free-plan" className="rounded-2xl border border-slate-200 bg-surface p-6">
          <h2 id="free-plan" className="text-lg font-semibold text-slate-900">Free</h2>
          <p className="mt-1 text-3xl font-semibold text-slate-900">$0</p>
          <ul className="mt-5 space-y-2 text-sm text-slate-700">
            {FREE.map((f) => (
              <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />{f}</li>
            ))}
          </ul>
          {!auth.user && (
            <Link href="/login?next=/board" className="mt-6 block rounded-lg border border-slate-300 px-4 py-2.5 text-center text-sm font-medium text-slate-800 hover:bg-slate-50">
              Start free
            </Link>
          )}
        </section>

        <section aria-labelledby="pro-plan" className="rounded-2xl border-2 border-accent bg-surface p-6">
          <h2 id="pro-plan" className="text-lg font-semibold text-slate-900">Pro</h2>
          {/* The term plan leads: it matches a co-op term and is the lower monthly price. */}
          <p className="mt-1 text-3xl font-semibold text-slate-900">
            $7.25 <span className="text-base font-normal text-slate-500">CAD / mo · one co-op term</span>
          </p>
          <p className="text-sm text-slate-600">$29 CAD every 4 months, or $8 CAD month to month</p>
          <ul className="mt-5 space-y-2 text-sm text-slate-700">
            {PRO.map((f) => (
              <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />{f}</li>
            ))}
          </ul>
          <div className="mt-6 space-y-2">
            {isPro ? (
              <>
                <p className="text-sm text-emerald-700">
                  {sub?.status === "trialing" ? "You're on the free trial" : "You're on Pro"}
                  {sub?.current_period_end
                    ? ` · ${sub.cancel_at_period_end ? "ends" : sub.status === "trialing" ? "first charge" : "renews"} ${new Date(sub.current_period_end).toLocaleDateString()}`
                    : ""}
                </p>
                <form action="/api/billing/portal" method="post">
                  <button type="submit" className="w-full rounded-lg border border-slate-300 bg-surface px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50">
                    Manage billing
                  </button>
                </form>
              </>
            ) : (
              <>
                {cta("term", `Start ${TRIAL_DAYS}-day free trial · 4-month term`, true)}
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
