import type { Metadata } from "next";
import Link from "next/link";
import { createPublicClient } from "@/lib/supabase/server";
import { companyIndex, hiringNow } from "@/lib/data/companies";
import { CompanyLogo } from "@/components/CompanyLogo";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Companies hiring tech interns and new grads in Canada | Trackr",
  description: "Every company with internships, co-ops or new grad roles on Trackr: who is hiring this week, how many roles are open, and their hiring history.",
  alternates: { canonical: "/companies" },
};

export default async function CompaniesPage() {
  const supabase = createPublicClient();
  const [{ data: now }, { data: all }] = await Promise.all([hiringNow(supabase, 12), companyIndex(supabase)]);
  const open = (all ?? []).filter((c) => c.open_count > 0).sort((a, b) => a.name.localeCompare(b.name));
  const groups = Map.groupBy(open, (c) => (/[a-z]/i.test(c.name[0]) ? c.name[0].toUpperCase() : "#"));

  return (
    <div className="mx-auto max-w-5xl space-y-10">
      <header className="space-y-3">
        <p className="text-sm font-medium text-slate-950 underline-offset-2 hover:underline">{open.length.toLocaleString()} companies with open roles</p>
        <h1 className="font-display text-headline text-slate-900">Companies hiring in Canada</h1>
        <p className="max-w-2xl text-lg text-slate-600">Each page shows a company&rsquo;s open roles, how often it posts, and how fast Trackr found its last postings.</p>
      </header>

      {(now ?? []).length > 0 && (
        <section aria-labelledby="hiring-now" className="space-y-3">
          <h2 id="hiring-now" className="text-sm font-semibold text-slate-900">Hiring now · most new roles this week</h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {(now ?? []).map((c) => (
              <li key={c.slug}>
                <Link href={`/companies/${c.slug}`} className="lift flex items-center gap-3 rounded-xl bg-surface p-3 shadow-sm">
                  <CompanyLogo name={c.name} domain={c.domain} className="h-8 w-8" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-900">{c.name}</span>
                    <span className="block text-xs text-slate-500">{c.new_week} new this week</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="a-z" className="space-y-6">
        <h2 id="a-z" className="text-sm font-semibold text-slate-900">All companies with open roles</h2>
        {[...groups].map(([letter, list]) => (
          <div key={letter} className="rise grid gap-2 sm:grid-cols-[3rem_1fr]">
            <h3 className="font-mono text-sm text-slate-500">{letter}</h3>
            <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((c) => (
                <li key={c.slug}>
                  <Link href={`/companies/${c.slug}`} className="flex justify-between gap-2 rounded-lg py-1 text-sm text-slate-700 hover:text-slate-900">
                    <span className="truncate">{c.name}</span>
                    <span className="font-mono text-xs text-slate-500">{c.open_count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
