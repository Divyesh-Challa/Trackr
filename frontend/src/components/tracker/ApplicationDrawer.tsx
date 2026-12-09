"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import Dialog from "../ui/Dialog";
import { CompanyLogo } from "../CompanyLogo";
import AiTab from "./AiTab";
import OverviewTab from "./drawer/OverviewTab";
import ReceiptsTab from "./drawer/ReceiptsTab";
import StatusMenu from "./StatusMenu";
import WorkTab from "./drawer/WorkTab";
import { useApplication, useMoveApplication } from "@/lib/tracker-hooks";

type TabId = "overview" | "work" | "receipts" | "ai";
/** The old seven-tab names still work, so existing callers keep landing on the right section. */
export type Tab = TabId | "details" | "tasks" | "contacts" | "notes" | "history";

const ALIAS: Record<Tab, TabId> = {
  overview: "overview", work: "work", receipts: "receipts", ai: "ai",
  details: "overview", history: "overview", tasks: "work", contacts: "work", notes: "work",
};

export default function ApplicationDrawer({ id, onClose, initialTab }: { id: string | null; onClose: () => void; initialTab?: Tab }) {
  const app = useApplication(id);
  const move = useMoveApplication();
  const [tab, setTab] = useState<TabId>("overview");
  useEffect(() => setTab(initialTab ? ALIAS[initialTab] : "overview"), [id, initialTab]);

  const tabs: { id: TabId; label: string; count?: number }[] = [
    { id: "overview", label: "Overview" },
    { id: "work", label: "Tasks & notes", count: (app?.task_count ?? 0) + (app?.contact_count ?? 0) + (app?.note_count ?? 0) },
    { id: "receipts", label: "Receipts" },
    { id: "ai", label: "AI" },
  ];

  return (
    <Dialog
      open={Boolean(id && app)}
      onClose={onClose}
      variant="drawer"
      title={app ? app.role_title : ""}
      description={app?.company_name}
    >
      {app && (
        <div key={app.id} className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <CompanyLogo name={app.company_name} domain={app.company_domain} className="h-8 w-8" />
            <StatusMenu status={app.status} ariaLabel="Status" onChange={(status) => move.mutate({ id: app.id, status })} />
            {app.job_description_url && (
              <a
                href={app.job_description_url}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg shadow-sm px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Open posting <ExternalLink className="h-4 w-4" aria-hidden />
              </a>
            )}
          </div>
          <div role="tablist" aria-label="Application sections" className="-mx-5 flex gap-5 overflow-x-auto border-b border-slate-200 px-5">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`-mb-px shrink-0 border-b-2 py-2.5 text-sm font-medium transition ${
                  tab === t.id ? "border-slate-950 text-slate-950" : "border-transparent text-slate-500 hover:text-slate-900"
                }`}
              >
                {t.label}
                {t.count ? <span className="ml-1 tabular-nums text-slate-400">{t.count}</span> : null}
              </button>
            ))}
          </div>
          <div role="tabpanel">
            {tab === "overview" && <OverviewTab app={app} onDeleted={onClose} />}
            {tab === "work" && <WorkTab appId={app.id} />}
            {tab === "ai" && <AiTab appId={app.id} jobId={app.job_id} label={`${app.role_title} at ${app.company_name}`} />}
            {tab === "receipts" && <ReceiptsTab appId={app.id} />}
          </div>
        </div>
      )}
    </Dialog>
  );
}
