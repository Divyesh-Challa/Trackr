import { createPublicClient } from "@/lib/supabase/server";
import { feedPulse } from "@/lib/feed";
import Landing from "./Landing";

export const revalidate = 300;

export default async function HomePage() {
  // Signed-in visitors are sent to /home by middleware, so this page is the same for everyone.
  const supabase = createPublicClient();

  // Each query falls back to empty (no throw), so a database blip can't fail the page; ISR retries in 5 min.
  const [all, companies, pulse] = await Promise.all([
    supabase.from("jobs").select("id", { count: "exact", head: true }).eq("is_active", true),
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
  const topCompanies = [...byCompany.values()].filter((c) => c.domain).sort((a, b) => b.roles - a.roles).slice(0, 20);

  return (
    <Landing
      totalRoles={all.count ?? 0}
      companyCount={byCompany.size}
      topCompanies={topCompanies}
      pulse={pulse}
    />
  );
}
