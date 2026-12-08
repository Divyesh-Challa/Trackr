import { FeedSkeleton } from "./FeedSkeleton";

// Shown while the feed (or a job page) renders on the server, so a nav click responds at once.
export default function Loading() {
  return (
    <div role="status" aria-label="Loading jobs" className="space-y-4 pt-1">
      <div className="skeleton h-8 w-56 rounded-lg" />
      <div className="skeleton h-11 w-full rounded-xl" />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-surface shadow-sm">
          <FeedSkeleton />
        </ul>
        <div className="skeleton hidden h-[60vh] rounded-2xl lg:block" />
      </div>
    </div>
  );
}
