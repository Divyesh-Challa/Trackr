"use client";

import React, { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";

/** The free daily email of new postings that match the user's targets. */
export default function DigestSection() {
  const toast = useToast();
  const [on, setOn] = useState<boolean | null>(null);

  useEffect(() => {
    createClient().from("profiles").select("digest_opt_in").maybeSingle().then(({ data }) => setOn(data?.digest_opt_in ?? null));
  }, []);

  async function toggle(next: boolean) {
    setOn(next);
    const { data: { user } } = await createClient().auth.getUser();
    const { error } = await createClient().from("profiles").update({ digest_opt_in: next }).eq("id", user?.id ?? "");
    if (error) {
      setOn(!next);
      toast("Couldn't save that. Try again.", "error");
    } else toast(next ? "Daily digest on." : "Daily digest off.", "success");
  }

  return (
    <section aria-labelledby="digest-heading" className="mx-auto max-w-xl space-y-3 rounded-2xl border border-slate-200 bg-surface p-6 shadow-sm">
      <h2 id="digest-heading" className="flex items-center gap-2 text-base font-semibold text-slate-900">
        <Mail className="h-4 w-4" aria-hidden /> Daily digest
      </h2>
      <label className="flex min-h-10 items-start gap-3 text-sm text-slate-700">
        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={on ?? false} disabled={on === null}
          onChange={(e) => toggle(e.target.checked)} />
        <span>Email me each morning with up to 5 new postings that match my target roles and provinces. Nothing is sent on days with no new matches.</span>
      </label>
    </section>
  );
}
