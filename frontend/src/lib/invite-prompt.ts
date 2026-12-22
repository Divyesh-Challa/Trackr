import type { InviteMoment } from "./events";

export type InviteRequest = {
  moment: InviteMoment;
  /** Identifies what was celebrated, so the prompt shows once per thing (e.g. per Offer). Omit to always show. */
  seenKey?: string;
  /** Only for the Offer moment: lets the share image offer the job's term and the company. */
  offer?: { company: string; jobId: string | null };
};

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

/** Asks the prompt host to show the invite. The host decides whether this student has already seen it. */
export function requestInvite(req: InviteRequest): void {
  if (typeof window === "undefined") return;
  if (listeners.size === 0) pending = req;
  else listeners.forEach((fn) => fn(req));
}

const seenKeyFor = (code: string) => `trackr_invite_seen:${code}`;

/** Per student (their invite code), because one browser can serve several accounts. */
export function hasSeenInvite(code: string, key: string): boolean {
  try {
    return (JSON.parse(window.localStorage.getItem(seenKeyFor(code)) ?? "[]") as string[]).includes(key);
  } catch {
    return false;
  }
}

export function markInviteSeen(code: string, key: string): void {
  try {
    const seen: string[] = JSON.parse(window.localStorage.getItem(seenKeyFor(code)) ?? "[]");
    window.localStorage.setItem(seenKeyFor(code), JSON.stringify([...seen, key].slice(-200)));
  } catch {
    // Storage blocked: the prompt may show again, which is better than never.
  }
}
