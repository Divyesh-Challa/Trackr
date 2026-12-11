// What monitor_tick() returns, turned into push notifications.

export interface Page {
  key: string;
  kind: "open" | "repage" | "resolved";
  summary: string;
}

export interface Notification {
  title: string;
  body: string;
  url: string;
  tag: string;
}

// More pages than this in one tick become a single summary, so an outage is one buzz, not ten.
export const MAX_SINGLE = 3;

const LABEL: Record<Page["kind"], string> = { open: "Breach", repage: "Still breached", resolved: "Resolved" };

export function notifications(pages: Page[]): Notification[] {
  if (pages.length <= MAX_SINGLE) {
    return pages.map((p) => ({ title: `${LABEL[p.kind]}: ${p.key}`, body: p.summary, url: "/", tag: `monitor:${p.key}` }));
  }
  const firing = pages.filter((p) => p.kind !== "resolved").length;
  return [{
    title: `${firing} monitors breached, ${pages.length - firing} resolved`,
    body: pages.map((p) => `${p.kind === "resolved" ? "✓" : "!"} ${p.key}`).join(", ").slice(0, 200),
    url: "/",
    tag: "monitor:batch",
  }];
}
