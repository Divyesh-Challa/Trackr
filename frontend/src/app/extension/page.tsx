import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Autofill extension | Trackr",
  description: "Trackr's Chrome extension fills Greenhouse, Lever and Ashby applications from your profile. You press Submit.",
  alternates: { canonical: "/extension" },
};

const label = "font-mono text-[11px] uppercase tracking-[0.08em] text-slate-500";
const BOARDS = ["Greenhouse", "Lever", "Ashby"];
const STEPS = [
  "Create an API token in your profile.",
  "Install the extension and paste the token.",
  "Open an application and click Fill with Trackr.",
  "Check the answers, then press Submit yourself.",
];

export default function ExtensionPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
      <header className="max-w-2xl">
        <p className={label}>Autofill extension</p>
        <h1 className="mt-3 text-4xl font-medium tracking-tight text-slate-900 sm:text-5xl">Fill the form. Press Submit yourself.</h1>
        <p className="mt-4 text-lg text-slate-600">
          The extension fills application forms from your profile and apply kit, including your résumé file. It never submits for you.
        </p>
        <p className="mt-4 inline-block rounded border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-700">
          Coming to the Chrome Web Store
        </p>
      </header>

      <div className="mt-14 grid gap-10 border-t border-slate-200 pt-10 md:grid-cols-2">
        <section aria-labelledby="boards">
          <h2 id="boards" className="text-xl font-medium text-slate-900">Supported boards</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {BOARDS.map((b) => (
              <li key={b} className="rounded border border-slate-300 px-3 py-1 text-sm text-slate-800">{b}</li>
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
          <h2 id="setup" className="text-xl font-medium text-slate-900">Set up</h2>
          <ol className="mt-4 space-y-3 text-sm text-slate-700">
            {STEPS.map((s, i) => (
              <li key={s} className="flex gap-3">
                <span className="font-mono text-slate-500">0{i + 1}</span>
                {s}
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
