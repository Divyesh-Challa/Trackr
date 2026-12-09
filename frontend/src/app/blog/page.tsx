import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { GUIDES, readingMinutes } from "@/lib/blog";
import { monthName, type Figures } from "@/lib/reports";
import { createPublicClient } from "@/lib/supabase/server";
import { listReports } from "@/lib/data/reports";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Blog: guides for Canadian tech internships | Trackr",
  description: "Practical guides for Canadian students looking for tech co-ops, internships and new grad roles.",
  alternates: { canonical: "/blog", types: { "application/rss+xml": "/blog/feed.xml" } },
};

const date = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric" });

export default async function BlogIndex() {
  const [featured, ...rest] = GUIDES;
  const { data: reports } = await listReports(createPublicClient(), 12);
  const latest = reports?.[0] ? { month: reports[0].month, figures: reports[0].figures as unknown as Figures } : null;
  return (
    <div className="mx-auto max-w-3xl space-y-10 py-6">
      <header className="space-y-2">
        <h1 className="font-display text-headline text-slate-950">Blog</h1>
        <p className="text-slate-600">Guides for finding a tech co-op, internship or new grad role in Canada. <Link href="/blog/how-we-count" className="text-slate-950 underline-offset-2 hover:underline">How we count</Link> explains where our numbers come from.</p>
      </header>

      {latest && (
        <Link href={`/blog/reports/${latest.month.slice(0, 7)}`} aria-label={`Latest report: ${monthName(latest.month)}`} className="lift enter group block rounded-xl bg-surface p-6 shadow-sm ring-1 ring-slate-900/5 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Latest report · {monthName(latest.month)}</p>
          {/* eslint-disable-next-line no-restricted-syntax -- the one giant numeral, sized to the viewport on purpose */}
          <p className="mt-3 font-mono text-[clamp(4rem,20vw,9rem)] font-medium leading-none tracking-tighter tabular-nums text-slate-950">{latest.figures.total.toLocaleString("en-CA")}</p>
          <p className="mt-3 text-slate-700">new roles from {latest.figures.companies.toLocaleString("en-CA")} companies on the boards we check.</p>
          <p className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-slate-950 underline-offset-2 hover:underline">Read the report <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden /></p>
        </Link>
      )}

      <Link href={`/blog/${featured.slug}`} className="lift group block rounded-xl bg-surface p-6 shadow-sm ring-1 ring-slate-900/5">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Latest guide</p>
        <h2 className="mt-2 font-display text-title text-slate-950">{featured.title}</h2>
        <p className="mt-2 text-slate-600">{featured.description}</p>
        <p className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-slate-950 underline-offset-2 hover:underline">Read it <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden /></p>
      </Link>

      {reports && reports.length > 0 && (
        <section aria-labelledby="reports">
          <h2 id="reports" className="text-xs font-semibold uppercase tracking-wider text-slate-500">Monthly reports</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-3">
            {reports.map((r) => (
              <li key={r.month} className="rise">
                <Link href={`/blog/reports/${r.month.slice(0, 7)}`} className="lift block rounded-xl bg-surface p-4 shadow-sm ring-1 ring-slate-900/5">
                  <span className="block font-display text-title tabular-nums text-slate-950">{(r.figures as unknown as Figures).total.toLocaleString("en-CA")}</span>
                  <span className="block text-sm text-slate-600">new roles in {monthName(r.month)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="all-guides">
        <h2 id="all-guides" className="text-xs font-semibold uppercase tracking-wider text-slate-500">All guides</h2>
        <ol className="mt-3 divide-y divide-slate-200">
          {rest.map((g, i) => (
            <li key={g.slug} className="rise">
              <Link href={`/blog/${g.slug}`} className="group flex gap-4 py-4">
                <span className="w-6 pt-0.5 font-mono text-sm tabular-nums text-slate-400">{String(i + 2).padStart(2, "0")}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-slate-900 group-hover:underline">{g.title}</span>
                  <span className="mt-0.5 block text-sm text-slate-600">{g.description}</span>
                  <span className="mt-1 block text-xs text-slate-500">{date(g.date)} · {readingMinutes(g.body)} min read</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
