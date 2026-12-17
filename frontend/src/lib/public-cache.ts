import "server-only";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "./supabase/server";
import { companyProfile } from "./data/companies";
import {
  feedPulse,
  getJob,
  normalizePublicFeedFilters,
  publicFeedCacheKey,
  queryFeed,
  relatedJobs,
  type FeedFilters,
  type RelatedJobInput,
} from "./feed";

const runCachedPublicFeed = unstable_cache(
  async (_cacheKey: string, filters: FeedFilters) => queryFeed(createPublicClient(), filters),
  ["public-discover-feed"],
  { revalidate: 60, tags: ["discover-feed"] },
);

export function cachedPublicFeed(filters: FeedFilters) {
  const normalized = normalizePublicFeedFilters(filters);
  return runCachedPublicFeed(publicFeedCacheKey(normalized), normalized);
}

export const cachedPublicPulse = unstable_cache(
  async () => feedPulse(createPublicClient(), null),
  ["public-discover-pulse"],
  { revalidate: 60, tags: ["discover-pulse"] },
);

export const cachedPublicJob = unstable_cache(
  async (id: string) => getJob(createPublicClient(), id),
  ["public-job-detail"],
  { revalidate: 300, tags: ["job-detail"] },
);

const runCachedRelatedJobs = unstable_cache(
  async (id: string, companyName: string, disciplines: string[], skills: string[]) =>
    relatedJobs(createPublicClient(), { id, company_name: companyName, disciplines, skills }),
  ["public-related-jobs"],
  { revalidate: 300, tags: ["job-detail"] },
);

export function cachedRelatedJobs(job: RelatedJobInput) {
  const disciplines = [...new Set(job.disciplines)].sort((a, b) => a.localeCompare(b));
  const skills = [...new Set(job.skills ?? [])].sort((a, b) => a.localeCompare(b));
  return runCachedRelatedJobs(job.id, job.company_name, disciplines, skills);
}

export const cachedCompanyProfile = unstable_cache(
  async (slug: string) => {
    const { data } = await companyProfile(createPublicClient(), slug);
    return data ?? null;
  },
  ["public-company-profile"],
  { revalidate: 300, tags: ["company-profile"] },
);
