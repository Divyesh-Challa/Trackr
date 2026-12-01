import { createPublicClient } from "@/lib/supabase/server";
import { feedPulse, queryFeed, parseFeedParams } from "@/lib/feed";
import Landing from "./Landing";

export const revalidate = 300;

export default async function HomePage() {
  // Signed-in visitors are sent to /board by middleware, so this page is the same for everyone.
  const supabase = createPublicClient();

  const [{ jobs }, all, smaller, companies, pulse] = await Promise.all([
    // Lead with tech roles; the full feed is one click away.
    // Falls back to empty so a database blip (or the build's placeholder DB) can't fail the page; ISR retries in 5 min.
    queryFeed(supabase, parseFeedParams({ discipline: "software,data_ml,hardware", sort: "recent" })).catch(() => ({ jobs: [], total: 0 })),
    supabase.from("jobs").select("id", { count: "exact", head: true }).eq("is_active", true),
    supabase.from("jobs").select("id", { count: "exact", head: true }).eq("is_active", true).in("company_size", ["startup", "mid"]),
    supabase.from("jobs").select("company_name, company_domain").eq("is_active", true).limit(5000),
    feedPulse(supabase, null),
  ]);

  const byCompany = new Map<string, { name: string; domain: string | null; roles: number }>();
  for (const r of companies.data ?? []) {
    const c = byCompany.get(r.company_name) ?? { name: r.company_name, domain: null, roles: 0 };
    c.roles += 1;
    c.domain ??= r.company_domain;
    byCompany.set(r.company_name, c);
  }
  // Companies with a logo read better in the strip; most roles first.
  const topCompanies = [...byCompany.values()].filter((c) => c.domain).sort((a, b) => b.roles - a.roles).slice(0, 12);

  return (
    <Landing
      totalRoles={all.count ?? 0}
      smallerCompanyRoles={smaller.count ?? 0}
      companyCount={byCompany.size}
      latest={jobs}
      topCompanies={topCompanies}
      pulse={pulse}
    />
  );
}
