import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createPublicClient } from "@/lib/supabase/server";
import { reportForMonth } from "@/lib/data/reports";
import { label, monthDate, monthName, narrative, type Figures, type Item } from "@/lib/reports";
import { SITE_URL } from "@/lib/site";
import ShareRow from "@/components/blog/ShareRow";

export const revalidate = 3600;

async function load(slug: string) {
  const month = monthDate(slug);
  if (!month) return null;
  const { data } = await reportForMonth(createPublicClient(), month);
  return data ? { month: data.month, figures: data.figures as unknown as Figures } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ month: string }> }): Promise<Metadata> {
  const r = await load((await params).month);
  if (!r) return {};
  const title = `Canadian tech internship hiring: ${monthName(r.month)}`;
  return {
    title: `${title} | Trackr`,
    description: narrative(r.figures).slice(0, 2).join(" "),
    alternates: { canonical: `/blog/reports/${r.month.slice(0, 7)}` },
  };
}

function Bars({ title, items, format = (k: string) => k }: { title: string; items: Item[]; format?: (k: string) => string }) {
  if (!items.length) return null;
  const max = items[0].count;
  const id = `bars-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="rise">
      <h2 id={id} className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</h2>
      <ul className="mt-3 space-y-2">
        {items.map((i) => (
          <li key={i.key} className="grid grid-cols-[minmax(0,9rem)_1fr_3rem] items-center gap-3 text-sm">
            <span className="truncate text-slate-700">{format(i.key)}</span>
            <span className="h-2 rounded-full bg-slate-100">
              <span className="draw block h-2 rounded-full bg-slate-900" style={{ width: `${Math.max(2, (100 * i.count) / max)}%` }} />
            </span>
            <span className="text-right tabular-nums text-slate-600">{i.count.toLocaleString("en-CA")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function ReportPage({ params }: { params: Promise<{ month: string }> }) {
  const r = await load((await params).month);
  if (!r) notFound();
  const f = r.figures;
  const name = monthName(r.month);
  const url = `${SITE_URL}/blog/reports/${r.month.slice(0, 7)}`;

  return (
    <article className="mx-auto max-w-4xl space-y-10 py-6">
      <nav aria-label="Breadcrumb" className="text-sm text-slate-500">
        <Link href="/blog" className="hover:text-slate-900">Blog</Link> <span aria-hidden>/</span> <span className="text-slate-700">Monthly reports</span>
      </nav>
      <header className="space-y-3">
        <h1 className="font-display text-headline text-slate-950">Canadian tech internship hiring: {name}</h1>
        <ShareRow url={url} title={`Canadian tech internship hiring: ${name}`} />
      </header>

      <section aria-label="The month in one number" className="enter flex min-h-[60svh] flex-col justify-center rounded-xl bg-surface px-6 py-10 shadow-sm ring-1 ring-slate-900/5 sm:px-10">
        {/* eslint-disable-next-line no-restricted-syntax -- the one giant numeral, sized to the viewport on purpose */}
        <p className="font-mono text-[clamp(4.5rem,26vw,13rem)] font-medium leading-none tracking-tighter tabular-nums text-slate-950">{f.total.toLocaleString("en-CA")}</p>
        <p className="mt-4 text-lg text-slate-700">new roles on the boards we check in {name}, from <span className="font-mono tabular-nums">{f.companies.toLocaleString("en-CA")}</span> {f.companies === 1 ? "company" : "companies"}.</p>
      </section>

      <div className="space-y-3 text-base leading-relaxed text-slate-700">
        {narrative(f).map((s) => <p key={s}>{s}</p>)}
      </div>

      <div className="grid gap-10 sm:grid-cols-2">
        <Bars title="By field" items={f.by_discipline} format={label.discipline} />
        <Bars title="By city" items={f.by_city} />
        <Bars title="By term" items={f.by_term} format={label.term} />
        <Bars title="By type" items={f.by_type} format={label.type} />
      </div>
      <Bars title="Most new roles" items={f.top_companies} />

      <p className="border-t border-slate-200 pt-6 text-sm text-slate-500">
        {/* November 2026 is the one month rebuilt after it ended (migration 20261222020000_retag_software_disciplines.sql); every other month stays as built. */}
        These figures cover only the job boards Trackr checks{r.month === "2026-11-01" ? ". November was recounted on Dec 23 after a Software tagging fix." : ", and were frozen when the month ended."} <Link href="/blog/how-we-count" className="text-slate-950 underline-offset-2 hover:underline">How we count</Link>.
      </p>
    </article>
  );
}
