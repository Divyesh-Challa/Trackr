import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Plug, Puzzle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { CompanyLogo } from "@/components/CompanyLogo";

export const metadata: Metadata = { title: "Ready to apply | Trackr" };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric" });

/** The Apply stage: roles saved to the wishlist, soonest deadline first, each one click from its apply kit. */
export default async function ApplyPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("applications")
    .select("id, job_id, company_name, role_title, deadline_at, created_at")
    .eq("status", "wishlist")
    .order("deadline_at", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false });
  const rows = data ?? [];

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-medium tracking-tight text-slate-950">Ready to apply</h1>
        <p className="text-sm text-slate-600">Roles on your wishlist. Open one to build its apply kit; you always press Submit yourself.</p>
      </header>

      {rows.length ? (
        <ul aria-label="Wishlist roles" className="divide-y divide-slate-200 rounded-xl bg-surface shadow-sm">
          {rows.map((a) => (
            <li key={a.id}>
              <Link href={a.job_id ? `/discover/${a.job_id}` : `/board?open=${a.id}`} className="group flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50">
                <CompanyLogo name={a.company_name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">{a.role_title}</span>
                  <span className="block truncate text-[13px] text-slate-600">{a.company_name}</span>
                </span>
                {a.deadline_at && <span className="shrink-0 font-mono text-xs text-slate-500">Due {day(a.deadline_at)}</span>}
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-xl bg-surface px-4 py-10 text-center shadow-sm">
          <p className="text-sm text-slate-600">Nothing on your wishlist yet. Save roles from the feed and they line up here.</p>
          <Link href="/discover" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent">
            Browse the feed <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
      )}

      <section aria-label="Apply faster" className="grid gap-3 sm:grid-cols-2">
        <Link href="/settings/extension#api-tokens-heading" className="lift flex gap-3 rounded-xl bg-surface p-4 shadow-sm">
          <Puzzle className="mt-0.5 h-[18px] w-[18px] shrink-0 text-accent" aria-hidden />
          <span>
            <span className="block text-sm font-medium text-slate-900">Autofill extension</span>
            <span className="block text-[13px] text-slate-600">Fills Greenhouse, Lever and Ashby forms from your kit.</span>
          </span>
        </Link>
        <Link href="/mcp" className="lift flex gap-3 rounded-xl bg-surface p-4 shadow-sm">
          <Plug className="mt-0.5 h-[18px] w-[18px] shrink-0 text-accent" aria-hidden />
          <span>
            <span className="block text-sm font-medium text-slate-900">Use Trackr in your AI assistant</span>
            <span className="block text-[13px] text-slate-600">Search roles and log applications from Claude or any MCP client.</span>
          </span>
        </Link>
      </section>
    </div>
  );
}
