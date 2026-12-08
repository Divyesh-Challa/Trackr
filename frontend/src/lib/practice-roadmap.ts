export type RoadmapQuestion = { id: number; category: string; discipline: string | null };

export const GROUPS = [
  { id: "behavioural", label: "Behavioural" },
  { id: "fundamentals", label: "Fundamentals" },
  { id: "role", label: "Your field" },
] as const;
export type GroupId = (typeof GROUPS)[number]["id"];

/** The questions a group holds; "role" is limited to the user's field. */
export const poolFor = <Q extends RoadmapQuestion>(qs: Q[], group: GroupId, discipline: string) =>
  qs.filter((q) => q.category === group && (group !== "role" || q.discipline === discipline));

export function groupProgress(qs: RoadmapQuestion[], answered: Set<number>, discipline: string) {
  return GROUPS.map((g) => {
    const pool = poolFor(qs, g.id, discipline);
    const done = pool.filter((q) => answered.has(q.id)).length;
    return { ...g, total: pool.length, answered: done, complete: pool.length > 0 && done === pool.length };
  });
}

/** First unanswered question of the least-complete group that still has one. */
export function nextQuestion<Q extends RoadmapQuestion>(qs: Q[], answered: Set<number>, discipline: string) {
  const open = groupProgress(qs, answered, discipline).filter((g) => g.total > g.answered);
  if (!open.length) return null;
  const g = open.reduce((a, b) => (b.answered / b.total < a.answered / a.total ? b : a));
  return { group: g.id, question: poolFor(qs, g.id, discipline).find((q) => !answered.has(q.id))! };
}

/** Today's question: rotates through the unanswered ones by day of year, else the first. */
export function pickToday<Q extends { id: number }>(pool: Q[], answered: Set<number>, dayOfYear: number): Q | undefined {
  const open = pool.filter((q) => !answered.has(q.id));
  return open.length ? open[dayOfYear % open.length] : pool[0];
}
