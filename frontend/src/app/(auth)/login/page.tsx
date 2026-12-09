import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Check } from "lucide-react";
import { activeJobCompanies, countActiveJobs } from "@/lib/data/jobs";
import { createPublicClient } from "@/lib/supabase/server";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };
export const revalidate = 300;

export default async function LoginPage() {
  const supabase = createPublicClient();
  // Real counts, or the line is left out; a database blip never fails sign-in.
  const [roles, companies] = await Promise.all([countActiveJobs(supabase), activeJobCompanies(supabase)]);
  const roleCount = roles.count ?? 0;
  const companyCount = new Set((companies.data ?? []).map((c) => c.company_name)).size;
  const facts = [
    roleCount > 0 && companyCount > 0 && `${roleCount.toLocaleString("en-CA")} open roles at ${companyCount.toLocaleString("en-CA")} companies right now`,
    "Postings are checked every hour, and closed ones drop off",
    "Autofill fills the form. You always press Submit",
  ].filter((f): f is string => Boolean(f));

  return (
    <div className="grid min-h-dvh md:grid-cols-2">
      <section aria-label="Why Trackr" className="relative hidden overflow-hidden bg-slate-100 md:flex md:flex-col md:justify-between md:p-12">
        {/* A faint accent glow behind the pitch. */}
        <div aria-hidden className="pointer-events-none absolute -left-1/4 -top-1/4 h-[80%] w-[90%] rounded-full bg-accent/10 blur-3xl" />
        <Link href="/" className="relative font-wordmark text-lg font-semibold text-slate-950">trackr</Link>
        <div className="enter relative max-w-lg">
          <p className="font-display text-headline text-slate-950">Every Canadian tech internship, in one loop.</p>
          <ul className="mt-8 space-y-3">
            {facts.map((f) => (
              <li key={f} className="flex gap-3 text-base text-slate-700">
                <Check className="mt-1 h-4 w-4 shrink-0 text-slate-950" aria-hidden />
                {f}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-500">For students and new grads in Canada.</p>
      </section>

      <div className="flex flex-col px-4 py-6 sm:px-6 md:justify-center md:px-12">
        <Link href="/" className="font-wordmark text-lg font-semibold text-slate-950 md:hidden">trackr</Link>
        <div className="enter mx-auto mt-16 flex w-full justify-center [--d:80ms] md:mt-0">
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
