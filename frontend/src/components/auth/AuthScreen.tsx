"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/safe-redirect";
import GoogleButton from "./GoogleButton";
import OtpBoxes from "./OtpBoxes";

type Mode = "signup" | "login";
type View = "start" | "code";

const RESEND_SECONDS = 30;
const field = "h-12 w-full border-0 border-b border-slate-300 bg-transparent px-0 text-base text-slate-950 placeholder:text-slate-400 transition-colors focus:border-slate-950 focus:outline-none focus:ring-0";
const primary = "press flex h-12 w-full items-center justify-center gap-2 rounded-full bg-slate-950 px-4 text-sm font-medium text-slate-50 hover:bg-slate-800 disabled:opacity-60";
const secondary = "press flex h-12 w-full items-center justify-center gap-2 rounded-full bg-surface px-4 text-sm font-medium text-slate-900 shadow-sm hover:bg-slate-50";
const linkBtn = "text-sm font-medium text-slate-700 underline underline-offset-4 hover:text-slate-950";

/** One screen for /signup and /login: Google and GitHub, then an emailed 6-digit code. */
export default function AuthScreen({ mode }: { mode: Mode }) {
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const signup = mode === "signup";

  const [view, setView] = useState<View>("start");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error") ? "That sign-in link is invalid or has expired. Try again." : null);
  const [googleReady, setGoogleReady] = useState<boolean | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const fail = (message: string) => { setError(message); setBusy(false); };

  // The session now exists in this browser; the server finishes referral, source and first-time redirect.
  const finish = useCallback(async () => {
    const res = await fetch("/auth/complete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ next }) });
    if (!res.ok) return fail("Signed in, but we couldn't finish setting up. Reload and try again.");
    const { redirect } = (await res.json()) as { redirect: string };
    window.location.assign(redirect);
  }, [next]);

  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  const oauth = async (provider: "google" | "github") => {
    setError(null);
    const { error } = await createClient().auth.signInWithOAuth({ provider, options: { redirectTo: redirectTo() } });
    if (error) setError(error.message);
  };

  const onGoogleToken = useCallback(async (idToken: string, nonce: string) => {
    setError(null);
    setBusy(true);
    const { error } = await createClient().auth.signInWithIdToken({ provider: "google", token: idToken, nonce });
    if (error) return fail(error.message);
    await finish();
  }, [finish]);

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!email.trim()) return setError("Enter your email first.");
    setError(null);
    setBusy(true);
    // emailRedirectTo keeps an email still carrying the old sign-in link working: it lands on /auth/callback.
    const { error } = await createClient().auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true, emailRedirectTo: redirectTo() },
    });
    if (error) return fail(error.message);
    setCode("");
    setResendIn(RESEND_SECONDS);
    setBusy(false);
    setView("code");
  };

  const verify = async (token: string) => {
    setError(null);
    setBusy(true);
    const { error } = await createClient().auth.verifyOtp({ email: email.trim(), token, type: "email" });
    if (error) {
      setCode("");
      return fail("That code didn't work. Check it, or ask for a new one.");
    }
    await finish();
  };

  const resend = async () => {
    if (resendIn > 0) return;
    setError(null);
    const { error } = await createClient().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo() } });
    if (error) return setError(error.message);
    setResendIn(RESEND_SECONDS);
  };

  const title = view === "code" ? "Check your email" : signup ? "Create your account" : "Welcome back";
  const subtitle = view === "code" ? <>We sent a 6-digit code to <strong>{email.trim()}</strong>.</>
    : signup ? "Free. Setup takes about 2 minutes." : "Sign in to pick up where you left off.";

  return (
    <div className="w-full max-w-[400px]">
      {view !== "start" && (
        <button type="button" onClick={() => { setError(null); setView("start"); }} className="mb-6 flex items-center gap-1 text-sm text-slate-600 hover:text-slate-950">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back
        </button>
      )}
      <h1 className="font-display text-headline text-slate-950">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">{subtitle}</p>

      {view === "start" && (
        <>
          <div className="mt-8 space-y-2">
            {googleReady === false ? (
              <button type="button" onClick={() => oauth("google")} className={secondary}>Continue with Google</button>
            ) : (
              <GoogleButton onIdToken={onGoogleToken} onReady={setGoogleReady} />
            )}
            <button type="button" onClick={() => oauth("github")} className={secondary}>Continue with GitHub</button>
          </div>
          <div className="my-6 flex items-center gap-3 text-xs text-slate-500">
            <span className="h-px flex-1 bg-slate-200" />or<span className="h-px flex-1 bg-slate-200" />
          </div>
          <form onSubmit={sendCode}>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700">Email</label>
            <input id="email" type="email" required autoComplete="email" placeholder="you@school.ca" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
            <button type="submit" disabled={busy} className={`${primary} mt-6`}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Email me a code
            </button>
          </form>
        </>
      )}

      {view === "code" && (
        <div className="mt-8">
          <OtpBoxes value={code} onChange={setCode} onComplete={verify} disabled={busy} />
          <button type="button" disabled={busy || code.length < 6} onClick={() => verify(code)} className={`${primary} mt-6`}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {signup ? "Create account" : "Sign in"}
          </button>
          <p className="mt-4 text-center text-sm text-slate-600">
            Didn&apos;t get it?{" "}
            <button type="button" disabled={resendIn > 0} onClick={resend} className={`${linkBtn} disabled:no-underline disabled:opacity-60`}>
              {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
            </button>
          </p>
        </div>
      )}

      {error && <p className="mt-4 text-sm text-red-600" role="alert">{error}</p>}

      {view === "start" && (
        <p className="mt-8 text-sm text-slate-600">
          {signup ? "Already have an account? " : "New to Trackr? "}
          <Link href={`${signup ? "/login" : "/signup"}${next !== "/home" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-slate-950 underline underline-offset-4">
            {signup ? "Log in" : "Create your account"}
          </Link>
        </p>
      )}
      {signup && view === "start" && (
        <p className="mt-4 text-xs text-slate-500">
          By continuing you agree to the <Link href="/terms" className="underline">terms</Link> and <Link href="/privacy" className="underline">privacy policy</Link>.
        </p>
      )}
    </div>
  );
}
