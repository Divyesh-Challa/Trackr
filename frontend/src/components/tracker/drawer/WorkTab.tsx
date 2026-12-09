"use client";

import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Field, inputClass } from "../AddApplicationDialog";
import { ListState, formatDate } from "./shared";
import { useContactMutations, useContacts, useNoteMutations, useNotes, useTaskMutations, useTasks } from "@/lib/tracker-hooks";

function Tasks({ appId }: { appId: string }) {
  const { data: tasks = [], isLoading, error } = useTasks(appId);
  const m = useTaskMutations(appId);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          m.add.mutate({ title: title.trim(), due: due || undefined }, { onSuccess: () => { setTitle(""); setDue(""); } });
        }}
        className="flex flex-wrap gap-2"
      >
        <label htmlFor="task-title" className="sr-only">New task</label>
        <input id="task-title" required maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Finish the OA" className={`${inputClass} min-w-0 flex-1`} />
        <label htmlFor="task-due" className="sr-only">Due date</label>
        <input id="task-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} className={`${inputClass} w-40`} />
        <button type="submit" disabled={m.add.isPending} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-60">Add</button>
      </form>
      <ListState loading={isLoading} error={error} empty={!tasks.length} emptyText="No tasks yet." />
      <ul className="divide-y divide-slate-100">
        {tasks.map((t) => (
          <li key={t.id} className="flex items-center gap-3 py-2.5">
            <input
              id={`task-${t.id}`}
              type="checkbox"
              checked={t.is_completed}
              onChange={(e) => m.toggle.mutate({ id: t.id, done: e.target.checked })}
              className="h-4 w-4 rounded-lg border-slate-300"
            />
            <label htmlFor={`task-${t.id}`} className={`flex-1 text-sm ${t.is_completed ? "text-slate-400 line-through" : "text-slate-800"}`}>
              {t.title}
              {t.due_date && <span className="ml-2 text-xs text-slate-500">due {formatDate(t.due_date)}</span>}
            </label>
            <button type="button" onClick={() => m.remove.mutate(t.id)} aria-label={`Delete task ${t.title}`} className="rounded-lg p-1 text-slate-400 hover:text-rose-600">
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950">
      <Plus className="h-4 w-4" aria-hidden /> {children}
    </button>
  );
}

function Contacts({ appId }: { appId: string }) {
  const { data: contacts = [], isLoading, error } = useContacts(appId);
  const m = useContactMutations(appId);
  const blank = { name: "", role_title: "", email: "", linkedin_url: "", notes: "" };
  const [c, setC] = useState(blank);
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-4">
      <ListState loading={isLoading} error={error} empty={!contacts.length} emptyText="No contacts yet. Add recruiters, referrers or interviewers." />
      <ul className="space-y-2">
        {contacts.map((p) => (
          <li key={p.id} className="flex items-start justify-between gap-3 rounded-xl shadow-sm p-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium text-slate-900">{p.name}{p.role_title && <span className="font-normal text-slate-600"> · {p.role_title}</span>}</p>
              <p className="mt-0.5 space-x-3 text-sm">
                {p.email && <a className="text-slate-950 underline-offset-2 hover:underline" href={`mailto:${p.email}`}>{p.email}</a>}
                {p.linkedin_url && /^https?:\/\//.test(p.linkedin_url) && (
                  <a className="text-slate-950 underline-offset-2 hover:underline" href={p.linkedin_url} target="_blank" rel="noopener noreferrer">LinkedIn</a>
                )}
              </p>
              {p.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{p.notes}</p>}
            </div>
            <button type="button" onClick={() => m.remove.mutate(p.id)} aria-label={`Delete contact ${p.name}`} className="rounded-lg p-1 text-slate-400 hover:text-rose-600">
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {!adding ? (
        <AddButton onClick={() => setAdding(true)}>Add a contact</AddButton>
      ) : (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          m.add.mutate(
            Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.trim() || undefined])) as { name: string },
            { onSuccess: () => { setC(blank); setAdding(false); } }
          );
        }}
        className="space-y-3 rounded-xl bg-slate-50 p-3"
      >
        <p className="text-sm font-medium text-slate-700">Add a contact</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor="c-name"><input id="c-name" required autoFocus maxLength={120} value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} className={inputClass} /></Field>
          <Field label="Role" htmlFor="c-role"><input id="c-role" maxLength={120} value={c.role_title} onChange={(e) => setC({ ...c, role_title: e.target.value })} className={inputClass} /></Field>
          <Field label="Email" htmlFor="c-email"><input id="c-email" type="email" maxLength={255} value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} className={inputClass} /></Field>
          <Field label="LinkedIn URL" htmlFor="c-li"><input id="c-li" type="url" maxLength={2048} value={c.linkedin_url} onChange={(e) => setC({ ...c, linkedin_url: e.target.value })} className={inputClass} /></Field>
        </div>
        <Field label="Notes" htmlFor="c-notes"><textarea id="c-notes" rows={2} maxLength={10000} value={c.notes} onChange={(e) => setC({ ...c, notes: e.target.value })} className={inputClass} /></Field>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => { setC(blank); setAdding(false); }} className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Cancel</button>
          <button type="submit" disabled={m.add.isPending} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-60">Add contact</button>
        </div>
      </form>
      )}
    </div>
  );
}

function Notes({ appId }: { appId: string }) {
  const { data: notes = [], isLoading, error } = useNotes(appId);
  const m = useNoteMutations(appId);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [adding, setAdding] = useState(false);
  const reset = () => { setTitle(""); setContent(""); setAdding(false); };
  return (
    <div className="space-y-4">
      {!adding ? (
        <AddButton onClick={() => setAdding(true)}>Add a note</AddButton>
      ) : (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          m.add.mutate({ title: title.trim(), content: content.trim() }, { onSuccess: reset });
        }}
        className="space-y-2"
      >
        <label htmlFor="note-title" className="sr-only">Note title</label>
        <input id="note-title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" className={inputClass} />
        <label htmlFor="note-body" className="sr-only">Note</label>
        <textarea id="note-body" required autoFocus rows={4} maxLength={50000} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Interview questions, what you talked about, salary notes…" className={inputClass} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={reset} className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Cancel</button>
          <button type="submit" disabled={m.add.isPending} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-60">Add note</button>
        </div>
      </form>
      )}
      <ListState loading={isLoading} error={error} empty={!notes.length} emptyText="No notes yet." />
      <ul className="space-y-2">
        {notes.map((n) => (
          <li key={n.id} className="rounded-xl shadow-sm p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-medium text-slate-900">{n.title || formatDate(n.created_at)}</p>
              <button type="button" onClick={() => m.remove.mutate(n.id)} aria-label="Delete note" className="rounded-lg p-1 text-slate-400 hover:text-rose-600">
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{n.content}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Tasks, contacts and notes for one application, stacked. */
export default function WorkTab({ appId }: { appId: string }) {
  const head = "mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500";
  return (
    <div className="space-y-8">
      <section aria-labelledby="work-tasks">
        <h3 id="work-tasks" className={head}>Tasks</h3>
        <Tasks appId={appId} />
      </section>
      <section aria-labelledby="work-contacts" className="border-t border-slate-200 pt-6">
        <h3 id="work-contacts" className={head}>Contacts</h3>
        <Contacts appId={appId} />
      </section>
      <section aria-labelledby="work-notes" className="border-t border-slate-200 pt-6">
        <h3 id="work-notes" className={head}>Notes</h3>
        <Notes appId={appId} />
      </section>
    </div>
  );
}
