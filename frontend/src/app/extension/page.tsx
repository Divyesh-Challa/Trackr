import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";

export const metadata: Metadata = {
  title: "Autofill extension | Trackr",
  description: "Trackr's Chrome extension fills Greenhouse, Lever, Ashby and Workday applications from your profile. You press Submit.",
  alternates: { canonical: "/extension" },
};

const label = "font-mono text-xs uppercase tracking-[0.08em] text-slate-500";
const STORE_URL = "https://chromewebstore.google.com/detail/trackr-autofill/nligknjmdapclobboolchjhgcomhedjc";
const BOARDS = ["Greenhouse", "Lever", "Ashby", "Workday"];
const STEPS: ReactNode[] = [
  "Create an API token in your profile.",
  <>
    <a href={STORE_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-slate-950 underline underline-offset-2">
      Install the extension
    </a>{" "}
    and paste the token.
  </>,
  "Open an application and click Fill with Trackr.",
  "Check the answers, then press Submit yourself.",
];

export default function ExtensionPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
      <header className="max-w-2xl">
        <p className={label}>Autofill extension</p>
        <h1 className="mt-3 font-display text-headline text-slate-900">Fill the form. Press Submit yourself.</h1>
        <p className="mt-4 text-lg text-slate-600">
          The extension fills application forms from your profile and apply kit, including your résumé file. It never submits for you.
        </p>
        <a
          href={STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex items-center gap-1.5 rounded-lg shadow-sm bg-surface px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
        >
          Get it on the Chrome Web Store <ExternalLink className="h-4 w-4" aria-hidden />
        </a>
      </header>

      <div className="mt-14 grid gap-10 border-t border-slate-200 pt-10 md:grid-cols-2">
        <section aria-labelledby="boards">
          <h2 id="boards" className="text-lg font-medium text-slate-900">Supported boards</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {BOARDS.map((b) => (
              <li key={b} className="rounded-lg shadow-sm px-3 py-1 text-sm text-slate-800">{b}</li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-slate-600">
            On these, standard fields and your résumé are filled. On any other board, a side panel gives you copy-ready answers.
          </p>
          <p className="mt-3 text-sm text-slate-600">
            When you press Submit, the extension can save a receipt of what you sent to your tracker.
          </p>
        </section>

        <section aria-labelledby="setup">
          <h2 id="setup" className="text-lg font-medium text-slate-900">Set up</h2>
          <ol className="mt-4 space-y-3 text-sm text-slate-700">
            {STEPS.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="font-mono text-slate-500">0{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          <Link
            href="/settings/extension#api-tokens-heading"
            className="mt-6 inline-flex h-10 items-center rounded-full bg-slate-900 px-5 text-sm font-medium text-background hover:opacity-90"
          >
            Create a token
          </Link>
        </section>
      </div>
    </div>
  );
}
