// Shown while the feed (or a job page) renders on the server, so a nav click responds at once.
export default function Loading() {
  return (
    <div role="status" aria-label="Loading jobs" className="space-y-4 pt-1">
      <div className="h-8 w-56 animate-pulse motion-reduce:animate-none rounded-lg bg-slate-200/70" />
      <div className="h-11 w-full animate-pulse motion-reduce:animate-none rounded-xl bg-slate-200/60" />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex gap-3 rounded-2xl border border-slate-200 bg-surface p-4">
              <div className="h-10 w-10 shrink-0 animate-pulse motion-reduce:animate-none rounded-lg bg-slate-200/70" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-24 animate-pulse motion-reduce:animate-none rounded bg-slate-200/70" />
                <div className="h-4 w-3/4 animate-pulse motion-reduce:animate-none rounded bg-slate-200/70" />
                <div className="h-3 w-1/2 animate-pulse motion-reduce:animate-none rounded bg-slate-200/60" />
              </div>
            </div>
          ))}
        </div>
        <div className="hidden h-[60vh] animate-pulse motion-reduce:animate-none rounded-2xl border border-slate-200 bg-surface lg:block" />
      </div>
    </div>
  );
}
