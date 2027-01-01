import React from "react";
import { Check, Loader2 } from "lucide-react";
import type { tailorOneBullet } from "@/app/actions/ai";
import { AiFreeTierNotice } from "@/components/AiFreeTierNotice";
import { MatchPill } from "@/components/MatchBadge";
import { TailorBulletView } from "@/components/TailorBulletView";
import type { queryFeed } from "@/lib/feed";
import { TRIAL_PRICE_LINE, TRIAL_VALUE_LINE, WATERLOO_EARNINGS_URL } from "@/lib/first-win";

type Job = Awaited<ReturnType<typeof queryFeed>>["jobs"][number];
export type SavedRole = { jobId: string; applicationId: string; title: string; company: string };

export function MatchesStep({ jobs, widened, picks, loading, failed, scored, saved, saving, saveError, onSave }: {
  jobs: Job[] | undefined; widened: boolean; picks: string[]; loading: boolean; failed: boolean; scored: boolean; saved: SavedRole[]; saving: boolean; saveError: string | null; onSave: (job: Job) => void;
}) {
  if (loading) return <p className="flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Finding roles…</p>;
  if (failed) return <p role="alert" className="text-sm text-red-700">Couldn&apos;t load roles. Continue and find them in the feed.</p>;
  if (!jobs?.length) return <p className="text-sm text-slate-600">No open roles right now. Your feed will fill as new ones arrive.</p>;
  return (
    <div className="space-y-3">
      {widened ? (
        <p className="text-sm text-slate-700">No open roles match every choice you made yet, so these are the top roles from the whole feed.</p>
      ) : picks.length === 0 ? (
        <p className="text-sm text-slate-700">No picks yet, so these are the top roles from the whole feed.</p>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-slate-700">Picked from your answers:</p>
          <ul aria-label="Your answers" className="flex flex-wrap gap-1.5">
            {picks.map((p) => (
              <li key={p} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{p}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-sm text-slate-700">
        {scored ? "Ranked by how well each fits your resume:" : "Match scores appear once your resume is read:"}
      </p>
      <ul className="divide-y divide-slate-100 rounded-xl bg-surface shadow-sm" aria-label="Top matches">
        {jobs.map((job) => {
          const done = saved.some((r) => r.jobId === job.id);
          return (
            <li key={job.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">{job.role_title}</p>
                <p className="truncate text-sm text-slate-600">{job.company_name}</p>
              </div>
              {scored && job.match_percent != null && <MatchPill percent={job.match_percent} />}
              {done ? (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700"><Check className="h-4 w-4" aria-hidden /> Saved</span>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => onSave(job)}
                  aria-label={`Save ${job.role_title} at ${job.company_name} to board`}
                  className="whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium shadow-sm hover:bg-slate-50 disabled:opacity-60"
                >
                  Save to board
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
      <p className="text-sm text-slate-600">Saved roles land in your board&apos;s wishlist.</p>
    </div>
  );
}

/** Asked under the roles the email would send, where a student can see what it holds, not before any role was shown. */
export function DigestChoice({ checked, likeThese, onChange }: { checked: boolean; likeThese: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-sm text-slate-700">
      <input type="checkbox" className="mt-0.5 h-4 w-4" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="font-medium text-slate-900">Email me new roles {likeThese ? "like these" : "that match my picks"} each morning.</span>{" "}
        Up to 5 a day, and nothing on days with no new matches.
      </span>
    </label>
  );
}

export function TailorStep({ target, tailored, pending, failed, freeTier, onTailor }: {
  target: SavedRole | undefined; tailored: Awaited<ReturnType<typeof tailorOneBullet>> | null; pending: boolean; failed: boolean; freeTier: boolean | undefined; onTailor: (applicationId: string) => void;
}) {
  if (!target) return <p className="text-sm text-slate-700">Save a role on the Matches step and we&apos;ll tailor one of your bullets to it. You can also skip this.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700">
        For <span className="font-medium text-slate-900">{target.title}</span> at {target.company}. This uses one of your free tailors this month.
      </p>
      {tailored?.ok ? (
        <TailorBulletView
          source={tailored.data.source.content}
          rewrite={tailored.data.text}
          note={tailored.data.reverted ? "The rewrite added a detail you didn't write, so we kept your wording." : tailored.data.why}
        />
      ) : (
        <>
          <button
            type="button"
            onClick={() => onTailor(target.applicationId)}
            disabled={pending}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {pending ? "Tailoring…" : "Tailor one bullet"}
          </button>
          {tailored && !tailored.ok && <p role="alert" className="text-sm text-red-700">{tailored.error}</p>}
          {failed && <p role="alert" className="text-sm text-red-700">Couldn&apos;t tailor that bullet. Try again or continue.</p>}
          {freeTier && <AiFreeTierNotice />}
        </>
      )}
    </div>
  );
}

export function TrialStep() {
  return (
    <div className="space-y-3 rounded-xl border-2 border-slate-950 bg-surface p-5">
      <p className="text-base text-slate-900">
        <span className="font-semibold">{TRIAL_PRICE_LINE}</span> {TRIAL_VALUE_LINE}
      </p>
      <a href={WATERLOO_EARNINGS_URL} target="_blank" rel="noreferrer" className="inline-block text-sm text-slate-700 underline underline-offset-2">
        Waterloo&apos;s average co-op earnings
      </a>
      <p className="text-sm text-slate-600">Free for 7 days. A card is needed to start; you&apos;re charged only if you keep Pro after the trial, and you can cancel any time before.</p>
    </div>
  );
}
