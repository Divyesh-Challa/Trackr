"use client";

import React, { useEffect, useState } from "react";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { Field, inputClass } from "../AddApplicationDialog";
import { WORK_MODELS, WorkModelField, type WorkModel } from "../FieldMenus";
import { ListState } from "./shared";
import { COLUMNS, STATUS_LABEL, shortDate } from "@/lib/board";
import { useDeleteApplication, useHistory, useUpdateApplication } from "@/lib/tracker-hooks";
import type { ApplicationPatch } from "@/lib/api";
import type { Application, ApplicationStatus } from "@/types";

type Section = "role" | "dates" | "description";
const toForm = (a: Application) => ({
  company_name: a.company_name,
  role_title: a.role_title,
  location: a.job_location ?? "",
  work_model: (a.work_model ?? "") as WorkModel,
  salary_text: a.salary_range ?? "",
  job_url: a.job_description_url ?? "",
  applied_at: a.status === "WISHLIST" ? "" : a.applied_date ?? "",
  deadline_at: a.deadline_at ?? "",
  follow_up_at: a.follow_up_at ?? "",
  description: a.raw_description ?? "",
});

const heading = "text-xs font-semibold uppercase tracking-wider text-slate-500";

/** One label and value; an empty value is a quiet "Add". Clicking either edits the section. */
function Fact({ label, value, onEdit, children }: { label: string; value: string; onEdit: () => void; children?: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-4 py-1.5">
      <dt className="w-32 shrink-0 text-sm text-slate-500">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-sm text-slate-900">
        {children ??
          (value ? (
            <button type="button" onClick={onEdit} className="text-left hover:text-slate-600">{value}</button>
          ) : (
            <button type="button" onClick={onEdit} aria-label={`Add ${label.toLowerCase()}`} className="text-slate-400 hover:text-slate-700">Add</button>
          ))}
      </dd>
    </div>
  );
}

function SectionHead({ title, editing, onEdit }: { title: string; editing: boolean; onEdit: () => void }) {
  return (
    <div className="flex items-center justify-between">
      <h3 className={heading}>{title}</h3>
      {!editing && (
        <button type="button" onClick={onEdit} aria-label={`Edit ${title.toLowerCase()}`} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-900">
          <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
        </button>
      )}
    </div>
  );
}

function History({ appId }: { appId: string }) {
  const { data: history = [], isLoading, error } = useHistory(appId);
  return (
    <section className="space-y-3 border-t border-slate-200 pt-5">
      <h3 className={heading}>History</h3>
      <ListState loading={isLoading} error={error} empty={!history.length} emptyText="No history yet." />
      <ol className="space-y-3 border-l border-slate-200 pl-4">
        {[...history].reverse().map((h) => (
          <li key={h.id} className="relative text-sm">
            <span className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-surface ${COLUMNS.find((c) => c.id === h.to_status)?.accent ?? "bg-slate-400"}`} aria-hidden />
            <p className="text-slate-900">
              {h.from_status
                ? <>Moved from {STATUS_LABEL[h.from_status as ApplicationStatus]} to <strong>{STATUS_LABEL[h.to_status as ApplicationStatus]}</strong></>
                : <>Added to <strong>{STATUS_LABEL[h.to_status as ApplicationStatus]}</strong></>}
            </p>
            <p className="text-xs text-slate-500">
              {new Date(h.transitioned_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function OverviewTab({ app, onDeleted }: { app: Application; onDeleted: () => void }) {
  const update = useUpdateApplication();
  const remove = useDeleteApplication();
  const [form, setForm] = useState(() => toForm(app));
  const [editing, setEditing] = useState<Section | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Reset only when switching applications, so a status change doesn't wipe unsaved edits.
  useEffect(() => {
    setForm(toForm(app));
    setEditing(null);
  }, [app.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  // Re-seed from the live row: a status move since opening may have stamped applied_at, and a stale form would erase it.
  const edit = (s: Section) => () => {
    setForm(toForm(app));
    setEditing(s);
  };
  const cancel = () => {
    setForm(toForm(app));
    setEditing(null);
  };
  // Each section saves only its own fields, so a save never overwrites data it didn't show.
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const fields: Record<Section, ApplicationPatch> = {
      role: {
        company_name: form.company_name.trim(),
        role_title: form.role_title.trim(),
        location: form.location.trim() || null,
        work_model: (form.work_model || null) as "REMOTE" | "HYBRID" | "ONSITE" | null,
        salary_text: form.salary_text.trim() || null,
        job_url: form.job_url.trim() || null,
      },
      dates: { applied_at: form.applied_at || null, deadline_at: form.deadline_at || null, follow_up_at: form.follow_up_at || null },
      description: { description: form.description || null },
    };
    if (!editing) return;
    update.mutate({ id: app.id, patch: fields[editing] }, { onSuccess: () => setEditing(null) });
  };

  const actions = (
    <div className="flex justify-end gap-2 pt-1">
      <button type="button" onClick={cancel} className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100">Cancel</button>
      <button type="submit" disabled={update.isPending} className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-60">
        {update.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        Save
      </button>
    </div>
  );
  const date = (iso: string | null | undefined) => (iso ? shortDate(iso) : "");
  const modelLabel = WORK_MODELS.find((m) => m.value === (app.work_model ?? ""))?.label ?? "";

  return (
    <div className="space-y-5">
      <section>
        <SectionHead title="Role" editing={editing === "role"} onEdit={edit("role")} />
        {editing === "role" ? (
          <form onSubmit={save} className="mt-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Company" htmlFor="d-company">
                <input id="d-company" required maxLength={200} value={form.company_name} onChange={(e) => set("company_name", e.target.value)} className={inputClass} />
              </Field>
              <Field label="Role" htmlFor="d-role">
                <input id="d-role" required maxLength={200} value={form.role_title} onChange={(e) => set("role_title", e.target.value)} className={inputClass} />
              </Field>
              <Field label="Location" htmlFor="d-location">
                <input id="d-location" maxLength={200} value={form.location} onChange={(e) => set("location", e.target.value)} className={inputClass} />
              </Field>
              <Field label="Work model" htmlFor="d-model">
                <WorkModelField id="d-model" value={form.work_model} onChange={(v) => set("work_model", v)} className={inputClass} />
              </Field>
              <Field label="Pay" htmlFor="d-pay">
                <input id="d-pay" maxLength={120} value={form.salary_text} onChange={(e) => set("salary_text", e.target.value)} className={inputClass} />
              </Field>
              <Field label="Posting link" htmlFor="d-url">
                <input id="d-url" type="url" maxLength={2048} value={form.job_url} onChange={(e) => set("job_url", e.target.value)} className={inputClass} />
              </Field>
            </div>
            {actions}
          </form>
        ) : (
          <dl className="mt-1 divide-y divide-slate-100">
            <Fact label="Company" value={app.company_name} onEdit={edit("role")} />
            <Fact label="Role" value={app.role_title} onEdit={edit("role")} />
            <Fact label="Location" value={app.job_location ?? ""} onEdit={edit("role")} />
            <Fact label="Work model" value={app.work_model ? modelLabel : ""} onEdit={edit("role")} />
            <Fact label="Pay" value={app.salary_range ?? ""} onEdit={edit("role")} />
            <Fact label="Posting link" value={app.job_description_url ?? ""} onEdit={edit("role")}>
              {app.job_description_url && (
                <a href={app.job_description_url} target="_blank" rel="noopener noreferrer" className="break-all text-accent underline-offset-2 hover:underline">
                  {app.job_description_url.replace(/^https?:\/\/(www\.)?/, "")}
                </a>
              )}
            </Fact>
          </dl>
        )}
      </section>

      <section className="border-t border-slate-200 pt-5">
        <SectionHead title="Dates" editing={editing === "dates"} onEdit={edit("dates")} />
        {editing === "dates" ? (
          <form onSubmit={save} className="mt-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Applied on" htmlFor="d-applied">
                <input id="d-applied" type="date" value={form.applied_at} onChange={(e) => set("applied_at", e.target.value)} className={inputClass} />
              </Field>
              <Field label="Application deadline" htmlFor="d-deadline">
                <input id="d-deadline" type="date" value={form.deadline_at} onChange={(e) => set("deadline_at", e.target.value)} className={inputClass} />
              </Field>
              <Field label="Follow up on" htmlFor="d-follow" hint="Shows on the card a week ahead.">
                <input id="d-follow" type="date" value={form.follow_up_at} onChange={(e) => set("follow_up_at", e.target.value)} className={inputClass} />
              </Field>
            </div>
            {actions}
          </form>
        ) : (
          <dl className="mt-1 divide-y divide-slate-100">
            <Fact label="Applied on" value={app.status === "WISHLIST" ? "" : date(app.applied_date)} onEdit={edit("dates")} />
            <Fact label="Deadline" value={date(app.deadline_at)} onEdit={edit("dates")} />
            <Fact label="Follow up on" value={date(app.follow_up_at)} onEdit={edit("dates")} />
          </dl>
        )}
      </section>

      <section className="border-t border-slate-200 pt-5">
        <SectionHead title="Job description" editing={editing === "description"} onEdit={edit("description")} />
        {editing === "description" ? (
          <form onSubmit={save} className="mt-3 space-y-3">
            <Field label="Job description" htmlFor="d-desc" hint="Keep a copy here; postings often disappear after they close.">
              <textarea id="d-desc" rows={8} maxLength={100000} value={form.description} onChange={(e) => set("description", e.target.value)} className={inputClass} />
            </Field>
            {actions}
          </form>
        ) : app.raw_description ? (
          <p className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap text-sm text-slate-700">{app.raw_description}</p>
        ) : (
          <button type="button" onClick={edit("description")} className="mt-2 text-sm text-slate-400 hover:text-slate-700">Add a copy of the posting</button>
        )}
      </section>

      <History appId={app.id} />

      <div className="flex items-center border-t border-slate-200 pt-4">
        {confirmDelete ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-700">Delete this application and its tasks, contacts and notes?</span>
            <button
              type="button"
              onClick={() => {
                remove.mutate(app.id);
                onDeleted();
              }}
              className="rounded-lg bg-rose-600 px-3 py-1.5 font-medium text-white hover:bg-rose-700"
            >
              Delete
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-lg px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100">
              Keep
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50">
            <Trash2 className="h-4 w-4" aria-hidden /> Delete
          </button>
        )}
      </div>
    </div>
  );
}
