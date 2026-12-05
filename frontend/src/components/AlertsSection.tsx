"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";

const VAPID_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function keyBytes(base64url: string) {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

type State = "loading" | "unsupported" | "off" | "on" | "blocked";

/** A push the moment a new posting matches the user's target roles and provinces: 3 a day on Free, all on Pro. */
export default function AlertsSection() {
  const toast = useToast();
  const [pro, setPro] = useState<boolean | null>(null);
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    createClient().rpc("am_i_pro").then(({ data }) => setPro(Boolean(data)));
    if (!VAPID_KEY || !("serviceWorker" in navigator) || !("PushManager" in window)) return setState("unsupported");
    if (Notification.permission === "denied") return setState("blocked");
    navigator.serviceWorker.getRegistration("/sw.js")
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => setState(sub ? "on" : "off"));
  }, []);

  async function turnOn() {
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("blocked");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_KEY!) });
      const { endpoint, keys } = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const { error } = await createClient().from("push_subscriptions").upsert(
        { endpoint, p256dh: keys.p256dh, auth: keys.auth }, { onConflict: "endpoint", ignoreDuplicates: true });
      if (error) throw error;
      setState("on");
      toast("Instant alerts are on for this device.");
    } catch {
      toast("Couldn't turn on alerts on this device. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    const sub = await (await navigator.serviceWorker.getRegistration("/sw.js"))?.pushManager.getSubscription();
    if (sub) {
      await createClient().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      await sub.unsubscribe();
    }
    setState("off");
    setBusy(false);
  }

  const button = "rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-50";
  return (
    <section aria-labelledby="alerts-heading" className="mx-auto max-w-xl space-y-3 rounded-2xl border border-slate-200 bg-surface p-6 shadow-sm">
      <h2 id="alerts-heading" className="flex items-center gap-2 text-base font-semibold text-slate-900">
        <BellRing className="h-4 w-4" aria-hidden /> Instant alerts
      </h2>
      <p className="text-sm text-slate-600">
        A notification within minutes of a new posting that matches your target roles and provinces above. Leave
        them empty to hear about every new posting.
      </p>
      {pro === false && (
        <p className="text-sm text-slate-700">
          Free accounts get the first 3 matching alerts each day.{" "}
          <Link href="/pricing" className="font-medium text-accent underline">Pro gets every one</Link>.
        </p>
      )}
      {state === "unsupported" ? (
        <p className="text-sm text-slate-700">
          This browser can&apos;t receive alerts. On iPhone, tap Share → Add to Home Screen, then open Trackr from there.
        </p>
      ) : state === "blocked" ? (
        <p className="text-sm text-slate-700">Notifications are blocked for Trackr. Allow them in your browser&apos;s site settings, then reload.</p>
      ) : state === "on" ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-emerald-700">On for this device.</p>
          <button type="button" onClick={turnOff} disabled={busy} className={`${button} border border-slate-300 text-slate-800 hover:bg-slate-50`}>
            Turn off
          </button>
        </div>
      ) : (
        <button type="button" onClick={turnOn} disabled={busy || state === "loading" || pro === null}
          className={`${button} inline-flex items-center gap-2 bg-accent text-accent-ink hover:bg-accent-hover`}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Turn on for this device
        </button>
      )}
    </section>
  );
}
