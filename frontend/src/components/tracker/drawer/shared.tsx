import React from "react";

export function formatDate(iso: string) {
  return new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function ListState({ loading, error, empty, emptyText }: { loading: boolean; error: unknown; empty: boolean; emptyText: string }) {
  if (loading) return <p className="text-sm text-slate-500">Loading…</p>;
  if (error) return <p role="alert" className="text-sm text-rose-700">Couldn&apos;t load: {(error as Error).message}</p>;
  if (empty) return <p className="text-sm text-slate-500">{emptyText}</p>;
  return null;
}
