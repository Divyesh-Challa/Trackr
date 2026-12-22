import { createPublicClient } from "@/lib/supabase/server";
import { countActiveJobs, landingJobs } from "@/lib/data/jobs";
import { latestReport } from "@/lib/data/reports";
import { feedPulse } from "@/lib/feed";
import { MONTHLY_LIMITS, FREE_MONTHLY_LIMITS } from "@/lib/ai";
import { GUIDES } from "@/lib/blog";
import { monthName, monthSlug, narrative, type Figures } from "@/lib/reports";
import { discordInviteUrl } from "@/lib/discord";
import { aboveFloor, landingCounts, OPEN_FLOOR, panelRows, PROOF_FLOOR, toCardJobs, type LandingJob } from "@/lib/landing-stats";
import { buildCards } from "@/lib/social-cards";
import { FOUNDER } from "@/lib/founder";
import Landing from "./Landing";

const LIMIT_ROWS: [string, keyof typeof MONTHLY_LIMITS][] = [
  ["Résumé tailoring", "tailor"],
  ["Cover letters", "cover_letter"],
  ["Form answers", "screener_answers"],
  ["Job fit reviews", "job_match"],
];

export const revalidate = 300;

export default async function HomePage() {
  // Signed-in visitors are sent to /home by middleware, so this page is the same for everyone.
  const supabase = createPublicClient();

  // Each query falls back to empty (no throw), so a database blip can't fail the page; ISR retries in 5 min.
  const [all, jobsRes, pulse, latest] = await Promise.all([
    countActiveJobs(supabase),
    landingJobs(supabase),
    feedPulse(supabase, null),
    latestReport(supabase),
  ]);

  const jobs = (jobsRes.data ?? []) as LandingJob[];
  const byCompany = new Map<string, { name: string; domain: string | null; roles: number }>();
  for (const r of jobs) {
    const c = byCompany.get(r.company_name) ?? { name: r.company_name, domain: null, roles: 0 };
    c.roles += 1;
    c.domain ??= r.company_domain;
    byCompany.set(r.company_name, c);
  }
  // Companies with a logo read better in the strip; most roles first.
  const topCompanies = [...byCompany.values()].filter((c) => c.domain).sort((a, b) => b.roles - a.roles).slice(0, 20);

  const counts = landingCounts(jobs);
  const openRoles = all.count ?? 0;
  // A median from a handful of roles is noise, so it needs the same sample floor as before.
  const speedMin = pulse.speedMedianMin != null && pulse.speedSamples >= PROOF_FLOOR ? pulse.speedMedianMin : null;
  const cards = buildCards(toCardJobs(jobs), new Date())
    .filter((c) => c.big !== null ? Number(c.big.replace(/,/g, "")) > 0 : c.rows.length > 0)
    .map(({ id, eyebrow, big, headline, rows, path }) => ({ id, eyebrow, big, headline, rows: rows.slice(0, 3), path }));

  return (
    <Landing
      totalRoles={openRoles}
      proof={{
        open: aboveFloor(openRoles, OPEN_FLOOR),
        speedMin,
        boardOnly: aboveFloor(counts.boardOnly, PROOF_FLOOR),
        outsideCs: aboveFloor(counts.outsideCs, PROOF_FLOOR),
      }}
      panel={panelRows(jobs)}
      termCounts={counts.termCounts.slice(0, 3)}
      cards={cards}
      founder={FOUNDER}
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
      discordUrl={discordInviteUrl()}
      guides={GUIDES.slice(0, 3).map(({ slug, title, description }) => ({ slug, title, description }))}
    />
  );
}
