import type { ApplicationStatus } from "../types";

// One fixed hue per status; the --st-* tokens live in theme.css for both themes. Full class strings so Tailwind sees them.
export const STATUS_HUE: Record<ApplicationStatus, { dot: string; pill: string }> = {
  WISHLIST: { dot: "bg-[rgb(var(--st-wishlist))]", pill: "border-[rgb(var(--st-wishlist)/0.45)] text-[rgb(var(--st-wishlist))]" },
  APPLIED: { dot: "bg-[rgb(var(--st-applied))]", pill: "border-[rgb(var(--st-applied)/0.45)] text-[rgb(var(--st-applied))]" },
  OA_SCHEDULED: { dot: "bg-[rgb(var(--st-oa))]", pill: "border-[rgb(var(--st-oa)/0.45)] text-[rgb(var(--st-oa))]" },
  INTERVIEWING: { dot: "bg-[rgb(var(--st-interviewing))]", pill: "border-[rgb(var(--st-interviewing)/0.45)] text-[rgb(var(--st-interviewing))]" },
  OFFER: { dot: "bg-[rgb(var(--st-offer))]", pill: "border-[rgb(var(--st-offer)/0.45)] text-[rgb(var(--st-offer))]" },
  REJECTED: { dot: "bg-[rgb(var(--st-rejected))]", pill: "border-[rgb(var(--st-rejected)/0.45)] text-[rgb(var(--st-rejected))]" },
  WITHDRAWN: { dot: "bg-[rgb(var(--st-withdrawn))]", pill: "border-[rgb(var(--st-withdrawn)/0.45)] text-[rgb(var(--st-withdrawn))]" },
};
