"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { listReceipts } from "@/app/actions/apply-kit";
import { ListState } from "./shared";

/** What was sent with this application, as saved from the apply kit. */
export default function ReceiptsTab({ appId }: { appId: string }) {
  const { data: receipts = [], isLoading, error } = useQuery({ queryKey: ["applications", appId, "receipts"], queryFn: () => listReceipts(appId) });
  return (
    <div className="space-y-4">
      <ListState loading={isLoading} error={error} empty={!receipts.length} emptyText="No receipts yet. Build an apply kit from the job's page and mark it submitted." />
      {receipts.map((r) => (
        <article key={r.id} className="space-y-3 rounded-xl shadow-sm p-3 text-sm">
          <p className="text-xs text-slate-500">Submitted {new Date(r.submitted_at).toLocaleString()}</p>
          <dl className="space-y-1.5">
            {r.answers.filter((a) => a.value).map((a, i) => (
              <div key={i}>
                <dt className="text-sm text-slate-500">{a.label}</dt>
                <dd className="whitespace-pre-wrap text-slate-900">{a.value}</dd>
              </div>
            ))}
          </dl>
          {r.bullets && (
            <details>
              <summary className="cursor-pointer font-medium text-slate-800">Tailored resume bullets</summary>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">{r.bullets.map((b) => <li key={b.bullet_id}>{b.text}</li>)}</ul>
            </details>
          )}
          {r.cover_letter && (
            <details>
              <summary className="cursor-pointer font-medium text-slate-800">Cover letter</summary>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{r.cover_letter}</p>
            </details>
          )}
        </article>
      ))}
    </div>
  );
}
