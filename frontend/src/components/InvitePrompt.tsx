"use client";

import React, { useEffect, useState } from "react";
import { Copy, Gift, Share2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { myReferral } from "@/lib/data/referrals";
import { fetchJobTerm } from "@/lib/data/job-term";
import { fetchApplications } from "@/lib/api";
import { logEvent, type InviteMoment } from "@/lib/events";
import { hasSeenInvite, markInviteSeen, onInviteRequest, type InviteRequest } from "@/lib/invite-prompt";
import { termLabel, upcomingTerms } from "@/lib/feed";
import {
  applicationsSentThisTerm, inviteLink, renderCard, shareOrDownload, termOf, type ShareCard,
} from "@/lib/share-cards";
import { useToast } from "@/components/ui/Toast";

const COPY: Record<InviteMoment, string> = {
  offer: "Congrats on the offer! Know someone searching for a co-op? You both get a month of Pro.",
  first_applied: "First application sent. Know a classmate who is applying too? You both get a month of Pro.",
  upgraded: "You're on Pro. Invite a friend and you both get a month of Pro free.",
  more_menu: "Share your term so far. A friend who joins with your link gets a month of Pro, and so do you.",
};

/** A small, dismissible invite prompt; share images are made only when the student asks. */
export default function InvitePrompt() {
  const toast = useToast();
  const [req, setReq] = useState<InviteRequest | null>(null);
  const [link, setLink] = useState("");
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [terms, setTerms] = useState<string[]>([]);
  const [term, setTerm] = useState("");
  const [withCompany, setWithCompany] = useState(false);
  useEffect(() => {
    // Requests resolve asynchronously; only the newest may open the prompt, and none after unmount.
    let latest = 0;
    const off = onInviteRequest(async (next) => {
      const ticket = ++latest;
      try {
        const { data } = await myReferral();
        const code = (data as { code: string }[] | null)?.[0]?.code;
        if (!code || ticket !== latest) return;
        if (next.seenKey && hasSeenInvite(code, next.seenKey)) return;

        const options = upcomingTerms();
        let jobTerm: string | null = null;
        if (next.offer?.jobId) {
          try {
            jobTerm = (await fetchJobTerm(createClient(), next.offer.jobId)).data?.term ?? null;
          } catch {
            // Falls back to the upcoming terms.
          }
          if (ticket !== latest) return;
        }
        const list = jobTerm && !options.includes(jobTerm) ? [jobTerm, ...options] : options;
        if (next.seenKey) markInviteSeen(code, next.seenKey);
        setTerms(list);
        setTerm(jobTerm ?? list[0]);
        setWithCompany(false);
        setSharing(false);
        setLink(inviteLink(window.location.origin, code));
        setReq(next);
        void logEvent(createClient(), "invite_shown", { where: next.moment });
      } catch (e) {
        console.error("invite prompt failed:", e);
      }
    });
    return () => {
      latest++;
      off();
    };
  }, []);

  if (!req) return null;
  const moment = req.moment;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      toast("Couldn't copy. Select the link and copy it by hand.", "error");
      return;
    }
    toast("Invite link copied.");
    void logEvent(createClient(), "invite_copied", { where: moment });
  }

  async function make(kind: "offer" | "season") {
    setBusy(true);
    try {
      let card: ShareCard;
      if (kind === "offer" && req?.offer) {
        card = { kind: "offer", term, company: withCompany ? req.offer.company : null, link };
      } else {
        const apps = await fetchApplications();
        card = { kind: "season", term: termOf(new Date()), count: applicationsSentThisTerm(apps), link };
      }
      const blob = await renderCard(card);
      const method = await shareOrDownload(blob, `trackr-${card.kind}.png`, `Join me on Trackr: ${link}`);
      if (method) {
        void logEvent(createClient(), "share_created", { kind: card.kind, method, company_included: card.kind === "offer" && card.company !== null });
      }
    } catch (e) {
      toast(`Couldn't make the image: ${(e as Error).message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  const btn = "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium shadow-sm hover:bg-slate-50 disabled:opacity-60";
  return (
    <aside
      role="complementary"
      aria-label="Invite a friend"
      className="fixed bottom-20 left-4 z-50 w-[calc(100%-2rem)] max-w-sm space-y-3 rounded-xl bg-surface p-4 text-sm text-slate-800 shadow-xl ring-1 ring-slate-200 sm:bottom-4"
    >
      <div className="flex items-start gap-2">
        <Gift className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
        <p className="flex-1">{COPY[moment]}</p>
        <button type="button" onClick={() => setReq(null)} aria-label="Dismiss" className="text-slate-500 hover:text-slate-800">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <input readOnly value={link} aria-label="Your invite link" onFocus={(e) => e.currentTarget.select()}
        className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-800" />
      {sharing && req.offer && (
        <div className="space-y-2">
          <label className="flex items-center gap-2">
            Term
            <select value={term} onChange={(e) => setTerm(e.target.value)} className="rounded-lg border border-slate-300 bg-surface px-2 py-1">
              {terms.map((t) => <option key={t} value={t}>{termLabel(t)}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={withCompany} onChange={(e) => setWithCompany(e.target.checked)} />
            Include {req.offer.company} on the image
          </label>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copy} className={btn}><Copy className="h-4 w-4" aria-hidden /> Copy link</button>
        {req.offer &&
          (sharing ? (
            <button type="button" onClick={() => make("offer")} disabled={busy} className={btn}>
              <Share2 className="h-4 w-4" aria-hidden /> Share offer image
            </button>
          ) : (
            <button type="button" onClick={() => setSharing(true)} className={btn}>
              <Share2 className="h-4 w-4" aria-hidden /> Make an offer image
            </button>
          ))}
        <button type="button" onClick={() => make("season")} disabled={busy} className={btn}>
          <Share2 className="h-4 w-4" aria-hidden /> Share my season
        </button>
      </div>
    </aside>
  );
}
