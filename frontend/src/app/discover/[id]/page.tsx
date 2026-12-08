import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { firstApplicationIdForJob } from "@/lib/data/applications";
import { companyProfile } from "@/lib/data/companies";
import { companySlug, getJob, relatedJobs } from "@/lib/feed";
import { JobRows } from "@/components/JobRows";
import { JobPage } from "../DiscoverView";
import { CompanySnapshot } from "../CompanySnapshot";

type Props = { params: Promise<{ id: string }> };

const loadJob = cache(async (id: string) => getJob(await createClient(), id));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const job = await loadJob((await params).id);
  if (!job) return { title: "Job not found | Trackr" };
  const place = job.locations[0] ?? "Canada";
  return {
    title: `${job.role_title} at ${job.company_name} | Trackr`,
    description: `${job.role_title} at ${job.company_name} in ${place}${job.salary ? `, ${job.salary}` : ""}. Apply on the employer's site and track it in Trackr.`,
    alternates: { canonical: `/discover/${job.id}` },
    openGraph: { title: `${job.role_title} at ${job.company_name}`, url: `/discover/${job.id}`, type: "website" },
    robots: job.is_active ? undefined : { index: false },
  };
}

/** Markdown to plain text: Google wants HTML or text in JobPosting.description, not markdown. */
function plainText(md?: string | null) {
  if (!md) return undefined;
  return md
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .replace(/[*_`]{1,3}([^*_`]+)[*_`]{1,3}/g, "$1")
    .trim();
}

/** schema.org JobPosting, so the listing is eligible for Google's job search. */
function jobPostingLd(job: NonNullable<Awaited<ReturnType<typeof loadJob>>>) {
  const remote = job.work_model === "REMOTE";
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.role_title,
    description: plainText(job.description),
    datePosted: job.posted_at ?? job.created_at,
    validThrough: job.deadline_at ?? undefined,
    employmentType: job.job_type === "new_grad" || job.job_type === "full_time" ? "FULL_TIME" : "INTERN",
    directApply: false,
    url: job.job_url,
    hiringOrganization: {
      "@type": "Organization",
      name: job.company_name,
      sameAs: job.company_domain ? `https://${job.company_domain}` : undefined,
    },
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressLocality: remote ? undefined : job.city || undefined,
        addressRegion: /^[A-Z]{2}$/.test(job.province) ? job.province : undefined,
        addressCountry: "CA",
      },
    },
    jobLocationType: remote ? "TELECOMMUTE" : undefined,
    applicantLocationRequirements: remote ? { "@type": "Country", name: "Canada" } : undefined,
  };
}

export default async function JobDetailPage({ params }: Props) {
  const job = await loadJob((await params).id);
  if (!job) notFound();

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const [{ data: tracked }, related, { data: company }] = await Promise.all([
    auth.user ? firstApplicationIdForJob(supabase, job.id) : { data: null },
    relatedJobs(supabase, job),
    companyProfile(supabase, companySlug(job.company_name)),
  ]);

  return (
    <div className="mx-auto grid max-w-6xl gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-4">
        <Link href="/discover" className="inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" aria-hidden /> All jobs
        </Link>
        {!job.is_active && (
          <p role="status" className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800">
            This posting has closed or been filled. It&apos;s kept here for reference.
          </p>
        )}
        <div className="rounded-2xl border border-slate-200 bg-surface p-6">
          <JobPage job={job} signedIn={Boolean(auth.user)} initiallyTracked={Boolean(tracked?.length)} />
        </div>
        {related.sameCompany.length > 0 && (
          <section aria-labelledby="same-company" className="space-y-2 pt-4">
            <h2 id="same-company" className="text-lg font-semibold text-slate-900">More at {job.company_name}</h2>
            <JobRows jobs={related.sameCompany} />
          </section>
        )}
        {related.similar.length > 0 && (
          <section aria-labelledby="similar" className="space-y-2 pt-4">
            <h2 id="similar" className="text-lg font-semibold text-slate-900">Similar roles</h2>
            <JobRows jobs={related.similar} />
          </section>
        )}
      </div>
      {company?.[0] && (
        <aside className="lg:sticky lg:top-20 lg:self-start lg:pt-9">
          <CompanySnapshot company={company[0]} />
        </aside>
      )}
      {job.is_active && job.description && (
        // "<" is escaped so a description can't close the script tag.
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jobPostingLd(job)).replace(/</g, "\\u003c") }}
        />
      )}
    </div>
  );
}
