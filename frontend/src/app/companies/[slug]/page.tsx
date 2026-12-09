import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ArrowRight } from "lucide-react";
import { createPublicClient } from "@/lib/supabase/server";
import { companyProfile } from "@/lib/data/companies";
import { companyJobs } from "@/lib/feed";
import { SITE_URL } from "@/lib/site";
import { CompanyLogo } from "@/components/CompanyLogo";
import { hasHistory } from "@/lib/company-history";
import { JobRows } from "@/components/JobRows";

export const revalidate = 300;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

const loadCompany = cache(async (slug: string) => {
  const { data } = await companyProfile(createPublicClient(), slug);
  return data?.[0] ?? null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await loadCompany((await params).slug);
  if (!c) return { title: "Not found | Trackr" };
  return {
    title: `${c.name} internships, co-ops & new grad jobs in Canada | Trackr`,
    description: `${c.open_count} open ${c.open_count === 1 ? "role" : "roles"} at ${c.name}, plus ${c.total_count.toLocaleString()} postings of hiring history on Trackr.`,
    alternates: { canonical: `/companies/${c.slug}` },
  };
}

const monthLabel = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleString("en-CA", { month: "short", timeZone: "UTC" });

export default async function CompanyPage({ params }: Props) {
  const c = await loadCompany((await params).slug);
  if (!c) notFound();
  const jobs = await companyJobs(createPublicClient(), c.names);
  const months = (c.monthly ?? []) as { month: string; count: number }[];
  const peak = Math.max(1, ...months.map((m) => m.count));
  const facts = [
    { label: "Open now", value: c.open_count.toLocaleString() },
    { label: "Postings tracked", value: c.total_count.toLocaleString() },
    c.median_days_open != null && { label: "Typical posting stays open", value: `${c.median_days_open} days` },
    c.speed_median_min != null && c.speed_samples >= 3 && { label: "Trackr found new roles in", value: `${c.speed_median_min} min (median)` },
  ].filter(Boolean) as { label: string; value: string }[];
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: c.name,
    ...(c.domain && { url: `https://${c.domain}` }),
    sameAs: `${SITE_URL}/companies/${c.slug}`,
  };

  return (
    <div className="mx-auto max-w-4xl space-y-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="Breadcrumb" className="text-sm text-slate-500">
        <Link href="/companies" className="hover:text-slate-900">Companies</Link> <span aria-hidden>/</span> <span className="text-slate-700">{c.name}</span>
      </nav>
      <header className="flex items-center gap-4">
        <CompanyLogo name={c.name} domain={c.domain} className="h-14 w-14" />
        <div>
          <h1 className="font-display text-title text-slate-900">{c.name}</h1>
          <p className="text-slate-600">
            Internships, co-ops and new grad roles{c.domain ? ` · ${c.domain}` : ""}
          </p>
        </div>
      </header>

      {hasHistory(months) && (
        <section aria-labelledby="history" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 id="history" className="text-xs font-semibold uppercase tracking-wider text-slate-500">New postings by month</h2>
            <p className="text-sm text-slate-600"><span className="font-mono text-title font-medium tabular-nums text-slate-950">{months.reduce((s, m) => s + m.count, 0).toLocaleString("en-CA")}</span> in the last {months.length} months</p>
          </div>
          <ol aria-hidden className="enter flex h-48 items-end gap-1.5 rounded-xl bg-surface p-4 shadow-sm ring-1 ring-slate-900/5 sm:h-64 sm:gap-2 sm:p-6">
            {months.map((m) => (
              <li key={m.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span className="font-mono text-xs tabular-nums text-slate-600">{m.count || ""}</span>
                <span className="draw-y w-full rounded-t-lg bg-accent" style={{ height: `${(m.count / peak) * 100}%` }} />
                <span className="text-xs text-slate-500">{monthLabel(m.month)}</span>
              </li>
            ))}
          </ol>
          <table className="sr-only">
            <caption>New postings by month at {c.name}</caption>
            <thead><tr><th scope="col">Month</th><th scope="col">New postings</th></tr></thead>
            <tbody>{months.map((m) => <tr key={m.month}><th scope="row">{monthLabel(m.month)} {m.month.slice(0, 4)}</th><td>{m.count}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {facts.map((f) => (
          <div key={f.label} className="rounded-xl bg-surface p-4 shadow-sm">
            <dt className="text-xs text-slate-500">{f.label}</dt>
            <dd className="mt-1 text-lg font-medium text-slate-900">{f.value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="open-roles" className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 id="open-roles" className="text-sm font-semibold text-slate-900">Open roles</h2>
          <Link href={`/discover?q=${encodeURIComponent(c.name)}`} className="inline-flex items-center gap-1 text-sm font-medium text-slate-950 underline-offset-2 hover:underline">
            Filter in the feed <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        {jobs.length ? <JobRows jobs={jobs} /> : <p className="text-sm text-slate-600">No open roles right now. Trackr checks {c.name}&rsquo;s board regularly; new postings show up here.</p>}
      </section>
    </div>
  );
}
