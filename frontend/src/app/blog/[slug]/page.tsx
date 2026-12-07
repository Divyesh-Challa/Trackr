import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import { GUIDES, getGuide, headingId, neighbours, readingMinutes, toc } from "@/lib/blog";
import { SITE_URL } from "@/lib/site";
import Toc from "@/components/blog/Toc";
import ShareRow from "@/components/blog/ShareRow";

export const dynamicParams = false;
export const generateStaticParams = () => GUIDES.map((g) => ({ slug: g.slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = getGuide((await params).slug);
  if (!g) return {};
  return {
    title: `${g.title} | Trackr`,
    description: g.description,
    alternates: { canonical: `/blog/${g.slug}` },
    openGraph: { type: "article", title: g.title, description: g.description, publishedTime: g.date },
  };
}

const date = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric" });
const text = (c: React.ReactNode) => (Array.isArray(c) ? c.join("") : String(c ?? ""));

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const g = getGuide((await params).slug);
  if (!g) notFound();
  const items = toc(g.body);
  const { newer, older } = neighbours(g.slug);
  const next = GUIDES.filter((x) => x.slug !== g.slug).slice(0, 3);
  const url = `${SITE_URL}/blog/${g.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: g.title,
    description: g.description,
    datePublished: g.date,
    mainEntityOfPage: url,
    publisher: { "@type": "Organization", name: "Trackr", url: SITE_URL },
  };

  return (
    <div className="mx-auto max-w-5xl py-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="Breadcrumb" className="text-sm text-slate-500">
        <Link href="/blog" className="hover:text-slate-900">Blog</Link> <span aria-hidden>/</span> <span className="text-slate-700">Guides</span>
      </nav>
      <div className="mt-4 grid gap-10 lg:grid-cols-[minmax(0,1fr)_220px]">
        <article className="min-w-0 max-w-2xl">
          <header className="space-y-3">
            <h1 className="text-4xl font-semibold tracking-tight text-slate-950">{g.title}</h1>
            <p className="text-lg text-slate-600">{g.description}</p>
            <p className="text-sm text-slate-500">{date(g.date)} · {readingMinutes(g.body)} min read</p>
            <ShareRow url={url} title={g.title} />
          </header>
          <div className="mt-8 text-[15px] leading-relaxed text-slate-700 [&_a]:text-accent [&_a]:underline [&_blockquote]:my-4 [&_blockquote]:border-l-2 [&_blockquote]:border-slate-300 [&_blockquote]:pl-4 [&_blockquote]:italic [&_h2]:mb-3 [&_h2]:mt-10 [&_h2]:scroll-mt-24 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-slate-900 [&_li]:mb-1 [&_ol]:mb-4 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-4 [&_strong]:text-slate-900 [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:pl-5">
            <ReactMarkdown components={{ h2: ({ children }) => <h2 id={headingId(text(children))}>{children}</h2> }}>{g.body}</ReactMarkdown>
          </div>

          <aside aria-label="Daily digest" className="mt-10 rounded-2xl bg-surface p-6 shadow-sm ring-1 ring-slate-900/5">
            <p className="text-lg font-medium text-slate-950">Get new roles before everyone else</p>
            <p className="mt-1 text-sm text-slate-600">Trackr checks Canadian company job boards every few minutes. Sign up free for a daily email of new postings that match what you&apos;re looking for.</p>
            <Link href="/login" className="mt-4 inline-flex rounded-full bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">Get the daily digest</Link>
          </aside>

          <nav aria-label="Older and newer" className="mt-10 grid gap-3 border-t border-slate-200 pt-6 text-sm sm:grid-cols-2">
            {newer ? <Link href={`/blog/${newer.slug}`} className="hover:text-accent"><span className="block text-xs text-slate-500">Newer</span>{newer.title}</Link> : <span />}
            {older && <Link href={`/blog/${older.slug}`} className="hover:text-accent sm:text-right"><span className="block text-xs text-slate-500">Older</span>{older.title}</Link>}
          </nav>
        </article>
        <aside className="hidden lg:block">
          <div className="sticky top-24">{items.length > 1 && <Toc items={items} />}</div>
        </aside>
      </div>

      <section aria-labelledby="read-next" className="mt-14 border-t border-slate-200 pt-8">
        <h2 id="read-next" className="text-xs font-semibold uppercase tracking-wider text-slate-500">Read next</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-3">
          {next.map((x) => (
            <li key={x.slug} className="rise">
              <Link href={`/blog/${x.slug}`} className="lift block h-full rounded-xl bg-surface p-4 shadow-sm ring-1 ring-slate-900/5">
                <span className="block font-medium text-slate-900">{x.title}</span>
                <span className="mt-1 block text-[13px] text-slate-600">{readingMinutes(x.body)} min read</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
