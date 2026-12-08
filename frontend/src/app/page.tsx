import { createPublicClient } from "@/lib/supabase/server";
import { feedPulse } from "@/lib/feed";
import { MONTHLY_LIMITS, FREE_MONTHLY_LIMITS } from "@/lib/ai";
import { GUIDES } from "@/lib/blog";
import { monthName, monthSlug, narrative, type Figures } from "@/lib/reports";
import Landing from "./Landing";

const LIMIT_ROWS: [string, keyof typeof MONTHLY_LIMITS][] = [
  ["Résumé tailoring", "tailor"],
  ["Cover letters", "cover_letter"],
  ["Form answers", "screener_answers"],
  ["Scout messages", "assistant"],
  ["Interview practice feedback", "practice_feedback"],
  ["Job fit reviews", "job_match"],
];

export const revalidate = 300;

export default async function HomePage() {
  // Signed-in visitors are sent to /home by middleware, so this page is the same for everyone.
  const supabase = createPublicClient();

  // Each query falls back to empty (no throw), so a database blip can't fail the page; ISR retries in 5 min.
  const [all, companies, pulse, latest] = await Promise.all([
    supabase.from("jobs").select("id", { count: "exact", head: true }).eq("is_active", true),
    supabase.from("jobs").select("company_name, company_domain").eq("is_active", true).limit(5000),
    feedPulse(supabase, null),
    supabase.from("monthly_reports").select("month, figures").order("month", { ascending: false }).limit(1).maybeSingle(),
  ]);

  const byCompany = new Map<string, { name: string; domain: string | null; roles: number }>();
  for (const r of companies.data ?? []) {
    const c = byCompany.get(r.company_name) ?? { name: r.company_name, domain: null, roles: 0 };
    c.roles += 1;
    c.domain ??= r.company_domain;
    byCompany.set(r.company_name, c);
  }
  // Companies with a logo read better in the strip; most roles first.
  const topCompanies = [...byCompany.values()].filter((c) => c.domain).sort((a, b) => b.roles - a.roles).slice(0, 20);

  return (
    <Landing
      totalRoles={all.count ?? 0}
      companyCount={byCompany.size}
      topCompanies={topCompanies}
      pulse={pulse}
      limits={LIMIT_ROWS.map(([label, k]) => ({ label, free: FREE_MONTHLY_LIMITS[k], pro: MONTHLY_LIMITS[k] }))}
      report={
        latest.data && (latest.data.figures as unknown as Figures).total > 0
          ? {
              slug: monthSlug(latest.data.month),
              name: monthName(latest.data.month),
              total: (latest.data.figures as unknown as Figures).total,
              companies: (latest.data.figures as unknown as Figures).companies,
              lines: narrative(latest.data.figures as unknown as Figures).slice(1, 3),
            }
          : null
      }
      guides={GUIDES.slice(0, 3).map(({ slug, title, description }) => ({ slug, title, description }))}
    />
  );
}
