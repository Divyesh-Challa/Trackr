"use client";

import React, { useEffect, useRef, useState } from "react";

export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";

interface GisApi {
  initialize(cfg: Record<string, unknown>): void;
  renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
}
declare global {
  interface Window { google?: { accounts: { id: GisApi } } }
}

const sha256Hex = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))))
    .map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Google Identity Services: Google's own window names this site, not the supabase.co address.
 * Google gets the SHA-256 of a random nonce and Supabase gets the raw one, which ties the ID token to this page load.
 * Reports `ready` false when the script cannot load or no client id is set, so the caller shows the redirect button.
 */
export default function GoogleButton({
  onIdToken, onReady,
}: { onIdToken: (idToken: string, rawNonce: string) => void; onReady: (ready: boolean) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const cbs = useRef({ onIdToken, onReady });
  cbs.current = { onIdToken, onReady };

  useEffect(() => {
    if (host.current) setWidth(Math.floor(host.current.getBoundingClientRect().width));
  }, []);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !width) { if (!GOOGLE_CLIENT_ID) cbs.current.onReady(false); return; }
    let cancelled = false;
    const init = async () => {
      if (cancelled || !window.google || !host.current) return;
      const raw = crypto.randomUUID() + crypto.randomUUID();
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        nonce: await sha256Hex(raw),
        use_fedcm_for_prompt: true,
        callback: (r: { credential: string }) => cbs.current.onIdToken(r.credential, raw),
      });
      window.google.accounts.id.renderButton(host.current, { type: "standard", theme: "outline", size: "large", shape: "pill", text: "continue_with", width });
      cbs.current.onReady(true);
    };
    if (window.google) void init();
    else {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => void init();
      s.onerror = () => cbs.current.onReady(false);
      document.head.appendChild(s);
    }
    return () => { cancelled = true; };
  }, [width]);

  return <div ref={host} className="flex h-11 w-full justify-center" data-testid="google-gis" />;
}
