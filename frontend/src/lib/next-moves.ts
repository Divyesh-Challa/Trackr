import { relativeDay } from "./board";

export type Move = { id: string; title: string; why: string; href: string; cta: string };

type App = { id: string; job_id: string | null; company_name: string; role_title: string; status: string; deadline_at: string | null; applied_at: string | null };

export type MoveState = {
  apps: App[];
  hasResume: boolean;
  practisedThisWeek: boolean;
  alertsOn: boolean;
  hasToken: boolean;
  today?: Date;
};

const DAY = 86_400_000;

/** Up to three things worth doing next, most urgent first, each from the user's own data. */
export function nextMoves(s: MoveState, limit = 3): Move[] {
  const today = s.today ?? new Date();
  const t = today.getTime();
  const moves: Move[] = [];

  if (!s.hasResume)
    moves.push({ id: "resume", title: "Add your résumé", why: "Match scores and apply kits read it.", href: "/resume", cta: "Add résumé" });

  const due = s.apps
    .filter((a) => a.status === "wishlist" && a.deadline_at && new Date(a.deadline_at).getTime() >= t - DAY && new Date(a.deadline_at).getTime() <= t + 7 * DAY)
    .sort((a, b) => a.deadline_at!.localeCompare(b.deadline_at!));
  for (const a of due.slice(0, 2))
    moves.push({
      id: `due-${a.id}`,
      title: `Apply to ${a.role_title} at ${a.company_name}`,
      why: `Closes ${relativeDay(a.deadline_at!, today)}.`,
      href: a.job_id ? `/discover/${a.job_id}` : `/board?open=${a.id}`,
      cta: "Open apply kit",
    });

  const quiet = s.apps
    .filter((a) => a.status === "applied" && a.applied_at && new Date(a.applied_at).getTime() <= t - 14 * DAY)
    .sort((a, b) => a.applied_at!.localeCompare(b.applied_at!));
  if (quiet[0])
    moves.push({
      id: `quiet-${quiet[0].id}`,
      title: `Follow up with ${quiet[0].company_name}`,
      why: `Applied ${relativeDay(quiet[0].applied_at!, today)}, no reply yet.`,
      href: `/board?open=${quiet[0].id}`,
      cta: "Open in tracker",
    });

  if (!s.apps.length)
    moves.push({ id: "save", title: "Save your first role", why: "Saved roles line up in Apply with their deadlines.", href: "/discover", cta: "Browse the feed" });
  if (!s.practisedThisWeek)
    moves.push({ id: "practice", title: "Practise one interview answer", why: "Nothing practised this week yet.", href: "/practice", cta: "Answer one" });
  if (!s.alertsOn)
    moves.push({ id: "alerts", title: "Turn on instant alerts", why: "Hear about new matching roles minutes after they post.", href: "/settings/alerts#alerts-heading", cta: "Turn on" });
  if (!s.hasToken)
    moves.push({ id: "autofill", title: "Set up autofill", why: "Fill Greenhouse, Lever and Ashby forms from your kit.", href: "/settings/extension#api-tokens-heading", cta: "Set up" });

  return moves.slice(0, limit);
}

/** Roles first seen in each of the last 24 hours, oldest hour first. */
export function hourlyCounts(firstSeen: string[], now = new Date(), hours = 24): number[] {
  const out = new Array<number>(hours).fill(0);
  const end = now.getTime();
  for (const iso of firstSeen) {
    const ago = Math.floor((end - new Date(iso).getTime()) / 3_600_000);
    if (ago >= 0 && ago < hours) out[hours - 1 - ago]++;
  }
  return out;
}

/** The last seven Toronto days (oldest first) and whether any activity fell on each. */
export function weekDots(activeDays: string[], now = new Date()): { day: string; active: boolean }[] {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" });
  const set = new Set(activeDays.map((d) => (d.length === 10 ? d : fmt.format(new Date(d)))));
  return Array.from({ length: 7 }, (_, i) => {
    const day = fmt.format(new Date(now.getTime() - (6 - i) * DAY));
    return { day, active: set.has(day) };
  });
}
