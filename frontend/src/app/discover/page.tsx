import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseAuthCookie } from "@/lib/supabase/middleware";
import { trackedJobIdsAmong } from "@/lib/data/applications";
import { previousActiveDay, profileFeedDefaults } from "@/lib/data/profiles";
import { cachedPublicFeed, cachedPublicPulse } from "@/lib/public-cache";
import { feedDefaults, feedPulse, feedSearchParams, feedTabCounts, parseFeedParams, queryFeed, withVisitorDefaults, trackedJobIds as trackedIdsFor } from "@/lib/feed";
import DiscoverView from "./DiscoverView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Discover Canadian internships, co-ops & new grad jobs | Trackr",
  description:
    "Tech internships, co-ops and new grad roles across Canada, pulled from company career sites and community lists, often minutes after they go live.",
  alternates: { canonical: "/discover" },
};

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = parseFeedParams(params);
  const cookieStore = await cookies();
  const supabase = hasSupabaseAuthCookie(cookieStore.getAll()) ? await createClient() : null;
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;

  if (!user) {
    const { filters: shown, techDefault } = withVisitorDefaults(params, filters);
    const [{ jobs, total }, pulse] = await Promise.all([
      filters.tracked || filters.hidden ? Promise.resolve({ jobs: [], total: 0 }) : cachedPublicFeed(shown),
      cachedPublicPulse(),
    ]);

    if (!jobs.length && filters.page > 1) redirect(`/discover?${feedSearchParams({ ...filters, page: 1 })}`);

    return (
      <DiscoverView
        jobs={jobs}
        total={total}
        filters={shown}
        techDefault={techDefault}
        signedIn={false}
        trackedJobIds={[]}
        pulse={pulse}
        tabCounts={null}
      />
    );
  }

  // A bare /discover opens on the user's own feed; "Clear all" and "Show all" add ?all=1 to stay unfiltered.
  if (!Object.keys(params).length) {
    const { data } = await profileFeedDefaults(supabase!, user.id);
    const saved = feedDefaults(data?.feed_defaults);
    if (saved) redirect(`/discover?${saved}`);
  }

  // "New since your last visit": postings first seen after the end of the user's previous active day.
  let since: string | null = null;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  const { data: prevDay } = await previousActiveDay(supabase!, today);
  if (prevDay?.[0]) since = new Date(Date.parse(`${prevDay[0].day}T00:00:00Z`) + 86_400_000).toISOString();

  const [{ jobs, total }, pulse, tabCounts] = await Promise.all([
    filters.tracked
      ? trackedIdsFor(supabase!, filters.tracked).then((ids) => queryFeed(supabase!, filters, ids))
      : queryFeed(supabase!, filters),
    feedPulse(supabase!, since),
    feedTabCounts(supabase!),
  ]);

  if (!jobs.length && filters.page > 1) redirect(`/discover?${feedSearchParams({ ...filters, page: 1 })}`);

  let trackedJobIds: string[] = [];
  if (jobs.length) {
    const { data } = await trackedJobIdsAmong(supabase!, jobs.map((j) => j.id));
    trackedJobIds = (data ?? []).flatMap((r) => (r.job_id ? [r.job_id] : []));
  }

  return (
    <DiscoverView
      jobs={jobs}
      total={total}
      filters={filters}
      signedIn
      trackedJobIds={trackedJobIds}
      pulse={pulse}
      tabCounts={tabCounts}
    />
  );
}
