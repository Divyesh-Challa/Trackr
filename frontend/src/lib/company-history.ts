export type MonthCount = { month: string; count: number };

/** A hiring-history chart needs a shape to show: at least two months with postings and five postings overall. */
export function hasHistory(months: MonthCount[]): boolean {
  return months.filter((m) => m.count > 0).length >= 2 && months.reduce((s, m) => s + m.count, 0) >= 5;
}
