import type { InviteMoment } from "./events";

export type InviteRequest = {
  moment: InviteMoment;
  /** Only for the Offer moment: lets the share image offer the job's term and the company. */
  offer?: { company: string; jobId: string | null };
};

const SEEN_KEY = "trackr_invite_seen";
type Listener = (req: InviteRequest) => void;
const listeners = new Set<Listener>();

// A page's effect can fire before the host has subscribed (children's effects run first), so a
// request made with no listener waits here and is delivered on subscribe.
let pending: InviteRequest | null = null;

export function onInviteRequest(fn: Listener): () => void {
  listeners.add(fn);
  if (pending) {
    const req = pending;
    pending = null;
    fn(req);
  }
  return () => void listeners.delete(fn);
}

/**
 * Asks the prompt host to show the invite. Each moment shows once per browser (the Offer moment
 * once per application), so a student who dismisses it is not asked again.
 */
export function requestInvite(req: InviteRequest, seenKey: string = req.moment): void {
  if (typeof window === "undefined") return;
  try {
    const seen: string[] = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? "[]");
    if (seen.includes(seenKey)) return;
    window.localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, seenKey].slice(-200)));
  } catch {
    // Storage blocked: show it anyway rather than never.
  }
  if (listeners.size === 0) pending = req;
  else listeners.forEach((fn) => fn(req));
}
