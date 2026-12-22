/** Sources that are the company's own job board, so `posted_at` is when the posting went live. */
export const ATS_SOURCES = new Set(["greenhouse", "lever", "ashby", "workable", "smartrecruiters", "recruitee"]);

/**
 * Minutes between a posting going live on the company's board and Trackr first seeing it, or null when
 * we can't say honestly: the date came from an aggregator, is date-only (midnight UTC), or the gap is
 * over a day (the posting predates our watching that company).
 */
export function seenAfterMinutes(source: string, postedAt: string | null, firstSeenAt: string): number | null {
  if (!postedAt || !ATS_SOURCES.has(source)) return null;
  const posted = new Date(postedAt);
  if (posted.getUTCHours() === 0 && posted.getUTCMinutes() === 0 && posted.getUTCSeconds() === 0) return null;
  const mins = (new Date(firstSeenAt).getTime() - posted.getTime()) / 60_000;
  return mins >= 0 && mins <= 24 * 60 ? Math.floor(mins) : null;
}

/** "under a minute", "27 min", "3h". */
export function formatSeenAfter(mins: number): string {
  if (mins < 1) return "under a minute";
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)}h`;
}
