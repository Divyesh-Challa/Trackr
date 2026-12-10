// Instant alerts: the pure part of ingest/alerts.py (grouping claimed postings into notifications).
// Sending Web Push (VAPID) is not part of the core port.

// Several matches in one run become a single summary, so a busy morning isn't a burst of buzzes.
export const MAX_SINGLE = 2;

export interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface Payload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

interface ClaimedRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  job_id: string | number;
  title: string;
  company_name: string;
  place: string;
}

/** (subscription, payload) pairs: one per posting, or one summary per device past MAX_SINGLE. */
export function notifications(rows: ClaimedRow[]): [Subscription, Payload][] {
  const byDevice = new Map<string, ClaimedRow[]>();
  for (const r of rows) {
    const list = byDevice.get(r.endpoint);
    if (list) list.push(r);
    else byDevice.set(r.endpoint, [r]);
  }
  const out: [Subscription, Payload][] = [];
  for (const [endpoint, jobs] of byDevice) {
    const sub = { endpoint, keys: { p256dh: jobs[0].p256dh, auth: jobs[0].auth } };
    if (jobs.length <= MAX_SINGLE) {
      for (const j of jobs) {
        out.push([sub, {
          title: `${j.company_name} · ${j.title}`,
          body: `Just posted · ${j.place}`,
          url: `/discover/${j.job_id}`,
          tag: String(j.job_id),
        }]);
      }
    } else {
      const names = [...new Set(jobs.map((j) => j.company_name))].join(", ");
      out.push([sub, {
        title: `${jobs.length} new postings match you`,
        body: [...names].slice(0, 120).join(""),
        url: "/discover?sort=recent",
        tag: "trackr-batch",
      }]);
    }
  }
  return out;
}
