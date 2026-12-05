"use client";

import React, { useEffect, useState } from "react";
import { Copy, Gift } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";

type Referral = { code: string; bonus_until: string | null; invited: number; rewarded: number };

const MAX_MONTHS = 6;

/** Invite link: a month of Pro for both people once the friend is set up and tracking a job. */
export default function ReferralSection() {
  const toast = useToast();
  const [ref, setRef] = useState<Referral | null>(null);

  useEffect(() => {
    createClient().rpc("my_referral").then(({ data }) => setRef((data as Referral[] | null)?.[0] ?? null));
  }, []);

  const link = ref ? `${window.location.origin}/?ref=${ref.code}` : "";
  const bonus = ref?.bonus_until && new Date(ref.bonus_until) > new Date() ? new Date(ref.bonus_until) : null;

  return (
    <section aria-labelledby="referral-heading" className="mx-auto max-w-xl space-y-3 rounded-2xl border border-slate-200 bg-surface p-6 shadow-sm">
      <h2 id="referral-heading" className="flex items-center gap-2 text-base font-semibold text-slate-900">
        <Gift className="h-4 w-4" aria-hidden /> Invite friends, get Pro
      </h2>
      <p className="text-sm text-slate-600">
        When a friend signs up with your link, finishes setup and tracks their first job, you both get a month of
        Pro free. You can earn up to {MAX_MONTHS} months.
      </p>
      {ref && (
        <>
          <div className="flex gap-2">
            <input readOnly value={link} aria-label="Your invite link" onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-800" />
            <button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => toast("Invite link copied."))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
              <Copy className="h-4 w-4" aria-hidden /> Copy
            </button>
          </div>
          <p className="text-sm text-slate-600">
            {ref.invited === 0 ? "No friends have joined yet." : `${ref.invited} joined · ${ref.rewarded} earned you a month.`}
            {bonus && ` Free Pro until ${bonus.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}.`}
          </p>
        </>
      )}
    </section>
  );
}
