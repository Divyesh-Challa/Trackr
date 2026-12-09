"use client";

import Link from "next/link";
import { CITIES, ROLES } from "@/lib/collections";

const linkClass = "text-slate-800 hover:text-slate-600";

export default function SiteFooter() {
  return (
    <footer className="mt-24 overflow-hidden bg-surface">
      <div className="mx-auto max-w-[1720px] px-4 pt-14 text-sm text-slate-600 sm:px-6">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <p className="max-w-[32ch] text-lg leading-snug text-slate-900">
            Every Canadian tech internship and co-op, with a tracker for each application.
          </p>
          <nav aria-label="Jobs by city" className="sm:space-y-2">
            <h2 className="text-slate-600">By city</h2>
            {CITIES.map((c) => (
              <Link key={c.slug} href={`/internships/${c.slug}`} className={`block py-2 sm:py-0 ${linkClass}`}>{c.name}</Link>
            ))}
          </nav>
          <nav aria-label="Jobs by role" className="sm:space-y-2">
            <h2 className="text-slate-600">By role</h2>
            {ROLES.map((r) => (
              <Link key={r.slug} href={`/roles/${r.slug}`} className={`block py-2 sm:py-0 ${linkClass}`}>{r.name}</Link>
            ))}
          </nav>
          <nav aria-label="Trackr" className="sm:space-y-2">
            <h2 className="text-slate-600">Trackr</h2>
            <Link href="/discover" className={`block py-2 sm:py-0 ${linkClass}`}>All jobs</Link>
            <Link href="/companies" className={`block py-2 sm:py-0 ${linkClass}`}>Companies</Link>
            <Link href="/features" className={`block py-2 sm:py-0 ${linkClass}`}>Features</Link>
            <Link href="/extension" className={`block py-2 sm:py-0 ${linkClass}`}>Autofill extension</Link>
            <Link href="/guide" className={`block py-2 sm:py-0 ${linkClass}`}>Internship guide</Link>
            <Link href="/blog" className={`block py-2 sm:py-0 ${linkClass}`}>Blog</Link>
            <Link href="/mcp" className={`block py-2 sm:py-0 ${linkClass}`}>Use with AI assistants</Link>
            <Link href="/pricing" className={`block py-2 sm:py-0 ${linkClass}`}>Pricing</Link>
            <Link href="/feedback" className={`block py-2 sm:py-0 ${linkClass}`}>Feedback</Link>
            <a href="mailto:divyeshchallavgr@gmail.com" className={`block py-2 sm:py-0 ${linkClass}`}>Contact</a>
          </nav>
        </div>
        <div className="mt-14 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <p>Listings link to the original postings.</p>
          <nav aria-label="Legal" className="flex gap-6 sm:justify-center">
            <Link href="/privacy" className={linkClass}>Privacy</Link>
            <Link href="/terms" className={linkClass}>Terms</Link>
          </nav>
          <p className="sm:text-right">© {new Date().getFullYear()} Trackr</p>
        </div>
        {/* The name closes the page at full width. */}
        <p
          aria-hidden
          // eslint-disable-next-line no-restricted-syntax -- the closing wordmark is sized to the viewport, not the type scale
          className="wordmark-settle mt-6 select-none pb-[0.04em] font-wordmark text-[22vw] font-semibold leading-[0.85] tracking-[-0.045em] text-slate-900 sm:text-[19vw] 2xl:text-[320px]"
        >
          trackr
        </p>
      </div>
    </footer>
  );
}
