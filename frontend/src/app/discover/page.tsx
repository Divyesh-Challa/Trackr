import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { feedDefaults, feedPulse, feedSearchParams, feedTabCounts, parseFeedParams, queryFeed, trackedJobIds as trackedIdsFor } from "@/lib/feed";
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
  const supabase = await createClient();

  // A bare /discover opens on the user's own feed; "Clear all" and "Show all" add ?all=1 to stay unfiltered.
  if (!Object.keys(params).length) {
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user) {
      const { data } = await supabase.from("profiles").select("feed_defaults").eq("id", auth.user.id).maybeSingle();
      const saved = feedDefaults(data?.feed_defaults);
      if (saved) redirect(`/discover?${saved}`);
    }
  }
  const { data: auth } = await supabase.auth.getUser();
  // "New since your last visit": postings first seen after the end of the user's previous active day.
  let since: string | null = null;
  if (auth.user) {
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
    const { data } = await supabase.from("user_activity").select("day").lt("day", today).order("day", { ascending: false }).limit(1);
    if (data?.[0]) since = new Date(Date.parse(`${data[0].day}T00:00:00Z`) + 86_400_000).toISOString();
  }
  const [{ jobs, total }, pulse, tabCounts] = await Promise.all([
    filters.tracked
      ? trackedIdsFor(supabase, filters.tracked).then((ids) => queryFeed(supabase, filters, ids))
      : queryFeed(supabase, filters),
    feedPulse(supabase, since),
    auth.user ? feedTabCounts(supabase) : null,
  ]);

  if (!jobs.length && filters.page > 1) redirect(`/discover?${feedSearchParams({ ...filters, page: 1 })}`);

  let trackedJobIds: string[] = [];
  if (auth.user && jobs.length) {
    const { data } = await supabase
      .from("applications")
      .select("job_id")
      .in("job_id", jobs.map((j) => j.id));
    trackedJobIds = (data ?? []).flatMap((r) => (r.job_id ? [r.job_id] : []));
  }

  return (
    <DiscoverView
      jobs={jobs}
      total={total}
      filters={filters}
      signedIn={Boolean(auth.user)}
      trackedJobIds={trackedJobIds}
      pulse={pulse}
      tabCounts={tabCounts}
    />
  );
}
