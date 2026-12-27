import type { ReportReason } from "@/lib/api";
import type { DiscoveredJob } from "@/types";

export const COMPANY_SIZE: Partial<Record<NonNullable<DiscoveredJob["company_size"]>, string>> = { startup: "Startup", mid: "Mid-size" };

export const PROGRAM_LABELS: Record<NonNullable<DiscoveredJob["job_type"]>, string> = {
  internship: "Internship",
  coop: "Co-op",
  new_grad: "New grad",
  full_time: "Full-time",
};

/** Boards the Trackr extension can fill. */
export const AUTOFILL_SOURCES = new Set(["greenhouse", "lever", "ashby", "workday"]);

export const SOURCE_LABELS: Record<string, string> = {
  greenhouse: "the company's Greenhouse board",
  lever: "the company's Lever board",
  ashby: "the company's Ashby board",
  workable: "the company's Workable board",
  smartrecruiters: "the company's SmartRecruiters board",
  recruitee: "the company's Recruitee board",
  simplify: "SimplifyJobs/Summer2027-Internships",
  "canadian-tech-internships": "negarprh/Canadian-Tech-Internships-2027",
  "canadian-internship-list": "Bobwillrule/Canadian-Internship-List",
};

export const REPORT_REASONS: { code: ReportReason; label: string }[] = [
  { code: "expired", label: "The posting is closed or expired" },
  { code: "wrong_info", label: "Details are wrong (pay, term, location)" },
  { code: "not_canada", label: "It isn't in Canada" },
  { code: "not_student", label: "It isn't a student or new grad role" },
  { code: "duplicate", label: "It's a duplicate of another listing" },
  { code: "other", label: "Something else" },
];
