"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { reportJob, type ReportReason } from "@/lib/api";
import type { DiscoveredJob } from "@/types";
import Dialog from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import { REPORT_REASONS } from "./labels";

export function ReportDialog({ job, open, onClose }: { job: DiscoveredJob; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const report = useMutation({
    mutationFn: () => reportJob(job.id, reason!, note),
    onSuccess: () => {
      toast("Thanks, we'll take a look at this listing.", "success");
      onClose();
    },
  });

  return (
    <Dialog open={open} onClose={onClose} title="Report this listing" description={`${job.role_title} at ${job.company_name}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (reason) report.mutate();
        }}
        className="space-y-4"
      >
        <fieldset className="space-y-1.5">
          <legend className="sr-only">What&apos;s wrong?</legend>
          {REPORT_REASONS.map((r) => (
            <label
              key={r.code}
              className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-sm transition ${
 reason === r.code ? "border-slate-950 bg-slate-950 text-slate-50" : "border-slate-200 text-slate-700 hover:bg-slate-50"
 }`}
            >
              <input
                type="radio"
                name="report-reason"
                value={r.code}
                checked={reason === r.code}
                onChange={() => setReason(r.code)}
                className="accent-accent"
              />
              {r.label}
            </label>
          ))}
        </fieldset>
        <label className="block text-sm text-slate-700">
          Anything else? <span className="text-slate-500">(optional)</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={3}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
          />
        </label>
        {report.isError && (
          <p role="alert" className="text-sm text-red-600">
            {report.error.message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button
            type="submit"
            disabled={!reason || report.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50"
          >
            {report.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Send report
          </button>
        </div>
      </form>
    </Dialog>
  );
}

