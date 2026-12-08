/** Share of a job's required and nice-to-have skills found on the viewer's resume. A group with no skills is null. */
export function matchBars(
  skills: string[] | undefined,
  preferred: string[] | undefined,
  have: string[] | null | undefined,
): { required: number | null; nice: number | null } | null {
  if (!have) return null; // unknown match: show nothing rather than a made-up bar
  const pref = new Set(preferred ?? []);
  const req = (skills ?? []).filter((s) => !pref.has(s));
  const mine = new Set(have);
  const frac = (list: string[]) =>
    list.length ? list.filter((s) => mine.has(s)).length / list.length : null;
  const bars = { required: frac(req), nice: frac([...pref]) };
  return bars.required == null && bars.nice == null ? null : bars;
}
