import { DEFAULT_TIMEZONE } from "./application-lifecycle";
import { TRIAL_DAYS } from "./stripe";

export function planPriceLabel(
  unitAmount?: number | null,
  currency?: string | null,
  interval?: string | null,
  intervalCount?: number | null,
): string {
  if (unitAmount == null) return "Trackr Pro";
  const dollars = (unitAmount / 100).toFixed(2).replace(/\.00$/, "");
  const code = (currency ?? "cad").toUpperCase();
  if (!interval) return `$${dollars} ${code}`;
  const cadence = intervalCount && intervalCount > 1 ? `${intervalCount} ${interval}s` : interval;
  return `$${dollars} ${code} / ${cadence}`;
}

function formatInZone(date: Date, timeZone: string | null | undefined, options: Intl.DateTimeFormatOptions): string {
  try {
    return new Intl.DateTimeFormat("en-US", { ...options, timeZone: timeZone || DEFAULT_TIMEZONE }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", { ...options, timeZone: DEFAULT_TIMEZONE }).format(date);
  }
}

export function formatTrialEndDate(trialEndUnix: number, timeZone?: string | null): string {
  return formatInZone(new Date(trialEndUnix * 1000), timeZone, {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

export function renderTrialEndingEmail({
  trialEnd,
  timeZone,
  planLabel,
  pricingUrl,
}: {
  trialEnd: number;
  timeZone?: string | null;
  planLabel: string;
  pricingUrl: string;
}): { subject: string; text: string } {
  const endDay = formatInZone(new Date(trialEnd * 1000), timeZone, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const endDateTime = formatTrialEndDate(trialEnd, timeZone);
  const subject = `Your Trackr Pro trial ends on ${endDay}`;

  const text = [
    "Hi,",
    "",
    `Your ${TRIAL_DAYS}-day Trackr Pro free trial ends on ${endDateTime} (in about 3 days).`,
    "",
    `Unless you cancel before then, your card will be charged ${planLabel}.`,
    "",
    "Manage or cancel your subscription:",
    pricingUrl,
    "",
    "-- Trackr",
  ].join("\n");

  return { subject, text };
}
