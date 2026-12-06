"use client";

import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { useEffect } from "react";

// A page that throws keeps the nav and footer; global-error.tsx only handles layout crashes.
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto max-w-md py-24 text-center">
      <p className="text-sm font-semibold text-accent">Something went wrong</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">This page didn&apos;t load</h1>
      <p className="mt-3 text-sm text-slate-600">It&apos;s usually a brief hiccup. Your tracker and saved data are safe.</p>
      <div className="mt-6 flex justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover"
        >
          Try again
        </button>
        <Link href="/discover" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Browse jobs
        </Link>
      </div>
    </div>
  );
}
