import type { Metadata } from "next";
import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { AUTOFILL, MCP, STAGES, type Badge } from "@/components/shell/nav";
import { FREE_MONTHLY_LIMITS, MONTHLY_LIMITS } from "@/lib/ai";

export const metadata: Metadata = {
  title: "Features | Trackr",
  description: "Everything Trackr does across Find, Prep, Apply and Track, and what is free or Pro.",
  alternates: { canonical: "/features" },
};

// One line per feature, keyed by href (nav.ts supplies the label, so the nav and this page can't drift).
const DESCRIPTIONS: Record<string, string> = {
  "/discover": "Every Canadian tech internship, co-op and new-grad role, refreshed every few minutes, with pay and eligibility read from the posting.",
  "/companies": "Who is hiring now, with each company's open roles.",
  "/resume": "Build a résumé and download it as a PDF. Import an existing PDF to start.",
  "/practice": "Practise interview questions and get feedback on your answers.",
  "/apply": "Your wishlist, soonest deadline first, with an apply kit for each role.",
  "/board": "Kanban and list views with deadlines, follow-ups, contacts and notes.",
  [AUTOFILL.href]: "Fills Greenhouse, Lever and Ashby forms from your profile. You press Submit.",
  [MCP.href]: "Search jobs and update your tracker from Claude and other AI assistants.",
};

type Item = { label: string; badge?: Badge; text: string; href?: string };

// Features the nav doesn't list, placed in their stage.
const EXTRA: Record<string, Item[]> = {
  find: [
    { label: "Alerts and daily digest", text: "Instant push alerts for matching postings, plus an optional daily email." },
    { label: "Scout", badge: "AI", text: "Ask in plain words and Scout searches the feed for you." },
  ],
  prep: [
    { label: "Résumé tailoring", badge: "AI", text: "Rewords your résumé for a posting without inventing anything you haven't done." },
    { label: "What Trackr remembers", text: "Facts you approve are reused in Scout, cover letters and answers. Edit or delete them any time." },
  ],
  apply: [
    { label: "Apply kit and cover letter", badge: "AI", text: "Tailored résumé, cover letter and answers to the form's questions, ready to copy." },
    { label: "Receipts", text: "A saved copy of what you submitted, for every application." },
    { label: AUTOFILL.label, text: DESCRIPTIONS[AUTOFILL.href], href: "/extension" },
    { label: "AI assistants (MCP)", text: DESCRIPTIONS[MCP.href], href: MCP.href },
  ],
  track: [
    { label: "Insights", text: "Your applications by stage and over time, from your own tracker.", href: "/board?view=insights" },
    { label: "Streaks and leaderboard", text: "Count the days you stay on top of your search. The leaderboard is opt-in." },
  ],
};

const AI_ROWS: [string, keyof typeof MONTHLY_LIMITS][] = [
  ["Résumé tailoring", "tailor"],
  ["Cover letters", "cover_letter"],
  ["Form answers", "screener_answers"],
  ["Scout messages", "assistant"],
  ["Interview practice feedback", "practice_feedback"],
  ["Job fit reviews", "job_match"],
  ["Résumé PDF imports", "resume_parse"],
];

const label = "font-mono text-xs uppercase tracking-[0.08em] text-slate-500";
const badgeCls = "ml-2 rounded-lg shadow-sm px-1.5 py-0.5 align-middle font-mono text-xs uppercase tracking-wide text-slate-600";

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
      <header className="max-w-2xl">
        <p className={label}>Features</p>
        <h1 className="mt-3 font-display text-headline text-slate-900">Find. Prep. Apply. Track.</h1>
        <p className="mt-4 text-lg text-slate-600">One loop for your internship search. You always press Submit yourself.</p>
      </header>

      <div className="mt-14 border-t border-slate-200">
        {STAGES.map((stage, i) => {
          const items: Item[] = [
            ...stage.tools.map((t) => ({ label: t.label, badge: t.badge, text: DESCRIPTIONS[t.href] ?? "" })),
            ...EXTRA[stage.id],
          ];
          return (
            <section key={stage.id} aria-labelledby={`stage-${stage.id}`} className="grid gap-6 border-b border-slate-200 py-10 md:grid-cols-[220px_1fr]">
              <div>
                <p className={label}>0{i + 1}</p>
                <h2 id={`stage-${stage.id}`} className="mt-2 font-display text-title text-slate-900">{stage.label}</h2>
              </div>
              <ul className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
                {items.map((f) => (
                  <li key={f.label}>
                    <h3 className="font-medium text-slate-900">
                      {f.href ? <Link href={f.href} className="hover:text-slate-600">{f.label}</Link> : f.label}
                      {f.badge && <span className={badgeCls}>{f.badge}</span>}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">{f.text}</p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <section aria-labelledby="matrix" className="mt-16">
        <p className={label}>Free and Pro</p>
        <h2 id="matrix" className="mt-2 font-display text-title text-slate-900">What each plan includes</h2>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-slate-500">
                <th scope="col" className="py-2 pr-4 font-normal">Per month</th>
                <th scope="col" className="py-2 pr-4 font-normal">Free</th>
                <th scope="col" className="py-2 font-normal">Pro</th>
              </tr>
            </thead>
            <tbody className="text-slate-800">
              {AI_ROWS.map(([name, key]) => (
                <tr key={key} className="border-b border-slate-200">
                  <th scope="row" className="py-3 pr-4 font-normal">{name}</th>
                  <td className="py-3 pr-4 font-mono">{FREE_MONTHLY_LIMITS[key] || <Minus className="h-4 w-4 text-slate-400" aria-label="Not included" />}</td>
                  <td className="py-3 font-mono">{MONTHLY_LIMITS[key]}</td>
                </tr>
              ))}
              <tr className="border-b border-slate-200">
                <th scope="row" className="py-3 pr-4 font-normal">Instant alerts</th>
                <td className="py-3 pr-4">First 3 a day</td>
                <td className="py-3">Every match</td>
              </tr>
              <tr className="border-b border-slate-200">
                <th scope="row" className="py-3 pr-4 font-normal">Active applications</th>
                <td className="py-3 pr-4 font-mono">50</td>
                <td className="py-3">Unlimited</td>
              </tr>
              <tr>
                <th scope="row" className="py-3 pr-4 font-normal">Feed, tracker, résumé builder, autofill</th>
                <td className="py-3 pr-4"><Check className="h-4 w-4 text-slate-500" aria-label="Included" /></td>
                <td className="py-3"><Check className="h-4 w-4 text-slate-500" aria-label="Included" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-slate-600">
          Prices and the trial are on <Link href="/pricing" className="text-slate-950 underline-offset-2 hover:underline">the pricing page</Link>.
        </p>
      </section>
    </div>
  );
}
