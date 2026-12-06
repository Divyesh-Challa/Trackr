const tone = (percent: number) =>
  percent >= 70 ? "text-emerald-700 bg-emerald-50" : percent >= 40 ? "text-amber-800 bg-amber-50" : "text-slate-600 bg-slate-100";

/** "72% skill match" with a small ring: the share of a job's skills that appear on the viewer's resume. */
export function MatchBadge({ percent }: { percent: number }) {
  const r = 5;
  const c = 2 * Math.PI * r;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${tone(percent)}`} title="Share of this job's skills that appear on your resume">
      <svg viewBox="0 0 14 14" className="h-3.5 w-3.5 -rotate-90" aria-hidden>
        <circle cx="7" cy="7" r={r} fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="2.5" />
        <circle cx="7" cy="7" r={r} fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray={c} strokeDashoffset={c * (1 - percent / 100)} strokeLinecap="round" />
      </svg>
      {percent}% skill match
    </span>
  );
}

/** The same score as a compact ring with the number inside, for the corner of a job card. */
export function MatchRing({ percent }: { percent: number }) {
  const r = 16;
  const c = 2 * Math.PI * r;
  return (
    <span
      role="img"
      aria-label={`${percent}% skill match`}
      title="Share of this job's skills that appear on your resume"
      className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-full ${tone(percent)}`}
    >
      <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
        <circle cx="20" cy="20" r={r} fill="none" stroke="currentColor" strokeOpacity=".18" strokeWidth="3" />
        <circle cx="20" cy="20" r={r} fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray={c} strokeDashoffset={c * (1 - percent / 100)} strokeLinecap="round" />
      </svg>
      <span className="text-[11px] font-semibold tabular-nums">{percent}%</span>
    </span>
  );
}
