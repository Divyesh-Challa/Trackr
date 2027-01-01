import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { countFeed, feedSearchParams, parseFeedParams, queryFeed } from "@/lib/feed";
import { picksShown } from "@/lib/first-win";
import { createClient } from "@/lib/supabase/client";
import type { Wants } from "./SetupSteps";

/** The value once it has stopped changing for `ms`, so tapping several chips in a row sends one count, not one per tap. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/**
 * How many open roles the setup answers so far leave: the saved feed defaults with the current picks laid over them,
 * the same filters Matches will use. The count and whether anything was picked come back together, so the line never
 * pairs a new answer with an old number.
 */
export function useMatchCount(savedDefaults: string | null, wants: Wants, eligibleOnly: boolean, enabled: boolean) {
  const saved = parseFeedParams(Object.fromEntries(new URLSearchParams(savedDefaults ?? "")));
  const params = useSettled(
    feedSearchParams({ ...saved, ...wants, eligibleOnly, page: 1, hidden: false, tracked: null }).toString(),
    250
  );
  return useQuery({
    queryKey: ["setup-count", params],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const filters = parseFeedParams(Object.fromEntries(new URLSearchParams(params)));
      return { count: await countFeed(createClient(), filters), picked: picksShown(filters).length > 0 };
    },
  });
}

/**
 * The top 3 open roles for the Matches step from the feed defaults the earlier steps saved, with the answers that chose them.
 * `profileDefaults` is in the key only so a refreshed profile refetches.
 */
export function useSetupMatches(savedDefaults: string | null, profileDefaults: string | null, scored: boolean, enabled: boolean) {
  return useQuery({
    queryKey: ["setup-matches", scored, savedDefaults ?? "", profileDefaults ?? ""],
    enabled,
    queryFn: async () => {
      const filters = parseFeedParams(Object.fromEntries(new URLSearchParams(savedDefaults ?? "")));
      const sort = scored ? "match" : "recommended";
      const picks = picksShown(filters);
      const { jobs } = await queryFeed(createClient(), { ...filters, page: 1, hidden: false, sort });
      if (jobs.length) return { jobs: jobs.slice(0, 3), widened: false, picks };
      // Narrow picks can match nothing; a saved role is the point of this step, so fall back to the whole feed and say so.
      const all = await queryFeed(createClient(), { ...parseFeedParams({}), page: 1, hidden: false, sort });
      return { jobs: all.jobs.slice(0, 3), widened: all.jobs.length > 0, picks };
    },
  });
}
