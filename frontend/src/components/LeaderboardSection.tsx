"use client";

import React, { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";

/** A public handle and the opt-in for the weekly leaderboard on Home. */
export default function LeaderboardSection() {
  const toast = useToast();
  const [loaded, setLoaded] = useState(false);
  const [handle, setHandle] = useState("");
  const [optIn, setOptIn] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    createClient().from("profiles").select("handle, leaderboard_opt_in").maybeSingle().then(({ data }) => {
      setHandle(data?.handle ?? "");
      setOptIn(data?.leaderboard_opt_in ?? false);
      setLoaded(true);
    });
  }, []);

  const valid = /^[a-z0-9_]{3,20}$/.test(handle);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const sb = createClient();
    const { data: { user } } = await sb.auth.getUser();
    const { error } = await sb.from("profiles").update({ handle: handle || null, leaderboard_opt_in: optIn && valid }).eq("id", user?.id ?? "");
    setSaving(false);
    if (error) toast(error.code === "23505" ? "That handle is taken. Try another." : "Couldn't save that. Try again.", "error");
    else toast(optIn && valid ? "You're on this week's board." : "Saved.", "success");
  }

  return (
    <section aria-labelledby="leaderboard-heading" className="space-y-3 border-t border-slate-200 pt-8">
      <h2 id="leaderboard-heading" className="flex items-center gap-2 text-base font-semibold text-slate-900">
        <Trophy className="h-4 w-4" aria-hidden /> Weekly leaderboard
      </h2>
      <p className="text-sm text-slate-600">Off by default. When on, other signed-in users see your handle and how many jobs you applied to and questions you practised this week. Never your name, email or the companies.</p>
      <form onSubmit={save} className="space-y-3">
        <label className="block text-sm text-slate-700">
          Handle
          <span className="mt-1 flex items-center rounded-lg border border-slate-300 bg-surface pl-3 text-sm">
            <span className="text-slate-500" aria-hidden>@</span>
            <input
              value={handle}
              disabled={!loaded}
              onChange={(e) => setHandle(e.target.value.toLowerCase())}
              maxLength={20}
              aria-describedby="handle-hint"
              className="w-full rounded-lg bg-transparent px-1 py-2 outline-none"
            />
          </span>
          <span id="handle-hint" className="mt-1 block text-xs text-slate-500">3–20 lowercase letters, digits or underscores.</span>
        </label>
        <label className="flex min-h-10 items-start gap-3 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={optIn} disabled={!loaded} onChange={(e) => setOptIn(e.target.checked)} />
          <span>Show me on the weekly leaderboard</span>
        </label>
        <button type="submit" disabled={!loaded || saving || (handle !== "" && !valid) || (optIn && !valid)} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50">
          {saving ? "Saving…" : "Save"}
        </button>
      </form>
    </section>
  );
}
