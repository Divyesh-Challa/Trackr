import type { DiscoveredJob } from "@/types";

export function placeLabel(job: DiscoveredJob) {
  if (job.locations.length > 1) return `${job.locations[0]} +${job.locations.length - 1}`;
  return job.locations[0] ?? ([job.city, job.province].filter(Boolean).join(", ") || "Canada");
}

export const trackInput = (job: DiscoveredJob, status: "WISHLIST" | "APPLIED") => ({
  company_name: job.company_name,
  role_title: job.role_title,
  status,
  salary_range: job.salary,
  job_location: placeLabel(job),
  work_model: job.work_model,
  job_id: job.id,
  job_url: job.job_url,
});
