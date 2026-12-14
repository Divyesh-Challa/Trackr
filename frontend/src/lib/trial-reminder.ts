const KNOWN_PLAN_LABELS: Record<string, string> = {
  trackr_pro_monthly: "$7.99 CAD / month",
  trackr_pro_term: "$29 CAD / 4 months",
};

export function planPriceLabel(
  lookupKey?: string | null,
  unitAmount?: number | null,
  currency?: string | null,
  interval?: string | null,
  intervalCount?: number | null,
): string {
  if (lookupKey && KNOWN_PLAN_LABELS[lookupKey]) return KNOWN_PLAN_LABELS[lookupKey];
  if (unitAmount == null) return "Trackr Pro";
  const dollars = (unitAmount / 100).toFixed(2).replace(/\.00$/, "");
  const code = (currency ?? "cad").toUpperCase();
  if (!interval) return `$${dollars} ${code}`;
  const cadence = intervalCount && intervalCount > 1 ? `${intervalCount} ${interval}s` : interval;
  return `$${dollars} ${code} / ${cadence}`;
}

export function formatTrialEndDate(trialEndUnix: number): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(trialEndUnix * 1000));
}

export function renderTrialEndingEmail({
  trialEnd,
  planLabel,
  manageUrl,
  pricingUrl,
}: {
  trialEnd: number | null;
  planLabel: string;
  manageUrl: string;
  pricingUrl: string;
}): { subject: string; text: string } {
  const endDate = trialEnd ? formatTrialEndDate(trialEnd) : null;
  const subject = endDate
    ? `Your Trackr Pro trial ends on ${endDate}`
    : "Your Trackr Pro trial ends in 3 days";

  const lines = [
    "Hi,",
    "",
    endDate
      ? `Your 7-day Trackr Pro free trial ends on ${endDate} (in about 3 days).`
      : "Your 7-day Trackr Pro free trial ends in about 3 days.",
    "",
    `Unless you cancel before then, your card will be charged ${planLabel}.`,
    "",
    "Manage or cancel your subscription:",
    manageUrl,
  ];
  if (manageUrl !== pricingUrl) {
    lines.push("", "If that link has expired, you can manage billing anytime at:", pricingUrl);
  }
  lines.push("", "-- Trackr");

  return { subject, text: lines.join("\n") };
}
