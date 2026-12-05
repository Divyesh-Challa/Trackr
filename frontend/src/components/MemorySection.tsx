"use client";

import React, { useEffect, useState } from "react";
import { Brain, Pencil, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";

type Memory = { id: string; fact: string; source: string };

/** "What Trackr remembers": facts Scout and the apply kit use, with add, edit and delete. */
export default function MemorySection() {
  const toast = useToast();
  const [items, setItems] = useState<Memory[] | null>(null);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; fact: string } | null>(null);

  const load = () =>
    createClient().from("user_memory").select("id, fact, source").order("created_at").then(({ data }) => setItems(data ?? []));
  useEffect(() => {
    load();
  }, []);

  const done = (error: { code?: string; message: string } | null, ok: string) => {
    if (error) toast(error.code === "23514" ? error.message : "Couldn't save that. Try again.", "error");
    else toast(ok, "success");
    load();
    return !error;
  };

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const fact = draft.trim();
    if (fact.length < 2) return;
    const { error } = await createClient().from("user_memory").insert({ fact });
    if (done(error, "Saved.")) setDraft("");
  }

  async function save() {
    if (!editing || editing.fact.trim().length < 2) return;
    const { error } = await createClient().from("user_memory").update({ fact: editing.fact.trim() }).eq("id", editing.id);
    if (done(error, "Updated.")) setEditing(null);
  }

  async function remove(id: string) {
    const { error } = await createClient().from("user_memory").delete().eq("id", id);
    done(error, "Forgotten.");
  }

  return (
    <section aria-labelledby="memory-heading" className="mx-auto max-w-xl scroll-mt-24 space-y-4 rounded-2xl border border-slate-200 bg-surface p-6 shadow-sm">
      <div>
        <h2 id="memory-heading" className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <Brain className="h-4 w-4" aria-hidden /> What Trackr remembers
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Scout and your apply kits use these facts, like &ldquo;Prefers backend roles&rdquo; or &ldquo;Can start in May 2027&rdquo;. Scout may suggest one; it&apos;s only saved if you say so.
        </p>
      </div>

      {items && items.length > 0 && (
        <ul aria-label="Your memories" className="divide-y divide-slate-200 rounded-xl border border-slate-200">
          {items.map((m) => (
            <li key={m.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              {editing?.id === m.id ? (
                <form className="flex min-w-0 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
                  <label htmlFor={`memory-${m.id}`} className="sr-only">Edit memory</label>
                  <input
                    id={`memory-${m.id}`}
                    autoFocus
                    maxLength={300}
                    value={editing.fact}
                    onChange={(e) => setEditing({ id: m.id, fact: e.target.value })}
                    onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                  />
                  <button type="submit" className="rounded-lg bg-accent px-2.5 py-1 text-[13px] font-medium text-accent-ink hover:bg-accent-hover">Save</button>
                  <button type="button" onClick={() => setEditing(null)} className="rounded-lg px-2 py-1 text-[13px] text-slate-600 hover:bg-slate-100">Cancel</button>
                </form>
              ) : (
                <>
                  <span className="min-w-0 flex-1 break-words text-slate-900">
                    {m.fact}
                    {m.source === "assistant" && <span className="ml-1.5 text-[13px] text-slate-500">· from Scout</span>}
                  </span>
                  <button type="button" onClick={() => setEditing({ id: m.id, fact: m.fact })} aria-label={`Edit "${m.fact}"`} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                    <Pencil className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  <button type="button" onClick={() => remove(m.id)} aria-label={`Forget "${m.fact}"`} className="rounded-lg p-1.5 text-red-700 hover:bg-red-50">
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 space-y-1.5">
          <label htmlFor="memory-new" className="block text-sm font-medium text-slate-700">Add a memory</label>
          <input
            id="memory-new"
            maxLength={300}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="e.g. I want roles in embedded systems"
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
          />
        </div>
        <button type="submit" disabled={draft.trim().length < 2} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-60">
          Remember
        </button>
      </form>
    </section>
  );
}
