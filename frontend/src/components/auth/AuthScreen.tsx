"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/safe-redirect";
import { MIN_PASSWORD, passwordStrength } from "@/lib/auth/password";
import GoogleButton from "./GoogleButton";
import OtpBoxes from "./OtpBoxes";
import Turnstile, { TURNSTILE_SITE_KEY, type TurnstileHandle } from "./Turnstile";

type Mode = "signup" | "login";
type View = "start" | "code" | "password" | "forgot" | "forgot-sent";

const RESEND_SECONDS = 30;
const field = "h-12 w-full border-0 border-b border-slate-300 bg-transparent px-0 text-base text-slate-950 placeholder:text-slate-400 transition-colors focus:border-slate-950 focus:outline-none focus:ring-0";
const primary = "press flex h-12 w-full items-center justify-center gap-2 rounded-full bg-slate-950 px-4 text-sm font-medium text-slate-50 hover:bg-slate-800 disabled:opacity-60";
const secondary = "press flex h-12 w-full items-center justify-center gap-2 rounded-full bg-surface px-4 text-sm font-medium text-slate-900 shadow-sm hover:bg-slate-50";
const linkBtn = "text-sm font-medium text-slate-700 underline underline-offset-4 hover:text-slate-950";

/** One screen for /signup and /login: Google and GitHub, then an email code or a password. */
export default function AuthScreen({ mode }: { mode: Mode }) {
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const signup = mode === "signup";

  const [view, setView] = useState<View>("start");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error") ? "That sign-in link is invalid or has expired. Try again." : null);
  const [googleReady, setGoogleReady] = useState<boolean | null>(null);
  const [resendIn, setResendIn] = useState(0);
  // A code sent to confirm a password sign-up verifies as "signup"; a sign-in code as "email".
  const [codeType, setCodeType] = useState<"email" | "signup">("email");
  const captcha = useRef<string | null>(null);
  const turnstile = useRef<TurnstileHandle>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const captchaOpts = () => (TURNSTILE_SITE_KEY && captcha.current ? { captchaToken: captcha.current } : {});
  const needsCaptcha = () => TURNSTILE_SITE_KEY !== "" && !captcha.current;
  const spent = () => { if (TURNSTILE_SITE_KEY) turnstile.current?.reset(); };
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
    if (needsCaptcha()) return setError("Finish the check below first.");
    setError(null);
    setBusy(true);
    const { error } = await createClient().auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true, ...captchaOpts() },
    });
    spent();
    if (error) return fail(error.message);
    setCodeType("email");
    setCode("");
    setResendIn(RESEND_SECONDS);
    setBusy(false);
    setView("code");
  };

  const verify = async (token: string) => {
    setError(null);
    setBusy(true);
    const { error } = await createClient().auth.verifyOtp({ email: email.trim(), token, type: codeType });
    if (error) {
      setCode("");
      return fail("That code didn't work. Check it, or ask for a new one.");
    }
    await finish();
  };

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (needsCaptcha()) return setError("Finish the check below first.");
    setError(null);
    if (signup) {
      if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
      if (!agreed) return setError("Agree to the terms to create your account.");
    }
    setBusy(true);
    const supabase = createClient();
    if (!signup) {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password, options: captchaOpts() });
      spent();
      if (error) return fail(error.message === "Invalid login credentials" ? "That email and password don't match. If you signed in with a code or Google before, use Email me a code instead." : error.message);
      return finish();
    }
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: name.trim() }, ...captchaOpts() } });
    spent();
    if (error) return fail(error.message);
    if (data.session) return finish();
    // Email confirmation is on: Supabase sent a code to confirm the address.
    setCodeType("signup");
    setCode("");
    setResendIn(RESEND_SECONDS);
    setBusy(false);
    setView("code");
  };

  const resend = async () => {
    if (resendIn > 0) return;
    if (needsCaptcha()) return setError("Finish the check below first.");
    setError(null);
    const supabase = createClient();
    const { error } = codeType === "signup"
      ? await supabase.auth.resend({ type: "signup", email: email.trim(), options: captchaOpts() })
      : await supabase.auth.signInWithOtp({ email: email.trim(), options: captchaOpts() });
    spent();
    if (error) return setError(error.message);
    setResendIn(RESEND_SECONDS);
  };

  const sendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (needsCaptcha()) return setError("Finish the check below first.");
    setError(null);
    setBusy(true);
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/reset-password")}`,
      ...captchaOpts(),
    });
    spent();
    if (error) return fail(error.message);
    setBusy(false);
    setView("forgot-sent");
  };

  const strength = passwordStrength(password);
  const title = view === "code" ? "Check your email" : view === "forgot" || view === "forgot-sent" ? "Reset your password" : signup ? "Create your account" : "Welcome back";
  const subtitle = view === "code" ? <>We sent a 6-digit code to <strong>{email.trim()}</strong>.</>
    : view === "forgot" ? "We'll email you a link to choose a new password."
    : view === "forgot-sent" ? <>If <strong>{email.trim()}</strong> has an account, a reset link is on its way.</>
    : signup ? "Free. Setup takes about 2 minutes." : "Sign in to pick up where you left off.";

  return (
    <div className="w-full max-w-[400px]">
      {view !== "start" && (
        <button type="button" onClick={() => { setError(null); setView(view === "forgot" || view === "forgot-sent" ? "password" : "start"); }} className="mb-6 flex items-center gap-1 text-sm text-slate-600 hover:text-slate-950">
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
            <Turnstile ref={turnstile} onToken={(t) => { captcha.current = t; }} />
            <button type="submit" disabled={busy} className={`${primary} mt-6`}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Email me a code
            </button>
          </form>
          <p className="mt-4 text-center text-sm text-slate-600">
            <button type="button" className={linkBtn} onClick={() => { setError(null); setView("password"); }}>
              {signup ? "Sign up with a password" : "Use a password"}
            </button>
          </p>
        </>
      )}

      {view === "code" && (
        <div className="mt-8">
          <OtpBoxes value={code} onChange={setCode} onComplete={verify} disabled={busy} />
          <button type="button" disabled={busy || code.length < 6} onClick={() => verify(code)} className={`${primary} mt-6`}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {signup ? "Create account" : "Sign in"}
          </button>
          <Turnstile ref={turnstile} onToken={(t) => { captcha.current = t; }} />
          <p className="mt-4 text-center text-sm text-slate-600">
            Didn&apos;t get it?{" "}
            <button type="button" disabled={resendIn > 0} onClick={resend} className={`${linkBtn} disabled:no-underline disabled:opacity-60`}>
              {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
            </button>
          </p>
        </div>
      )}

      {view === "password" && (
        <form onSubmit={submitPassword} className="mt-8 space-y-5">
          {signup && (
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-slate-700">Full name</label>
              <input id="name" type="text" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={field} />
            </div>
          )}
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700">Email</label>
            <input id="email" type="email" required autoComplete="email" placeholder="you@school.ca" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-slate-700">Password</label>
            <input id="password" type="password" required autoComplete={signup ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
            {signup && (
              <div className="mt-2" aria-live="polite">
                <div className="flex gap-1" aria-hidden>
                  {[1, 2, 3, 4].map((i) => (
                    <span key={i} className={`h-1 flex-1 rounded-full ${password && i <= strength.score ? (strength.score <= 1 ? "bg-red-500" : strength.score === 2 ? "bg-amber-500" : "bg-emerald-500") : "bg-slate-200"}`} />
                  ))}
                </div>
                <p className="mt-1 text-xs text-slate-500">{password ? `Password strength: ${strength.label}` : `At least ${MIN_PASSWORD} characters.`}</p>
              </div>
            )}
            {!signup && (
              <button type="button" className={`${linkBtn} mt-2`} onClick={() => { setError(null); setView("forgot"); }}>Forgot password?</button>
            )}
          </div>
          {signup && (
            <label className="flex items-start gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5" />
              <span>I agree to the <Link href="/terms" target="_blank" className="underline">terms</Link> and <Link href="/privacy" target="_blank" className="underline">privacy policy</Link>.</span>
            </label>
          )}
          <Turnstile ref={turnstile} onToken={(t) => { captcha.current = t; }} />
          <button type="submit" disabled={busy} className={primary}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {signup ? "Create account" : "Sign in"}
          </button>
          <p className="text-center">
            <button type="button" className={linkBtn} onClick={() => { setError(null); void sendCode(); }}>Email me a code instead</button>
          </p>
        </form>
      )}

      {view === "forgot" && (
        <form onSubmit={sendReset} className="mt-8">
          <label htmlFor="email" className="block text-sm font-medium text-slate-700">Email</label>
          <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
          <Turnstile ref={turnstile} onToken={(t) => { captcha.current = t; }} />
          <button type="submit" disabled={busy} className={`${primary} mt-6`}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Email me a reset link
          </button>
        </form>
      )}

      {error && <p className="mt-4 text-sm text-red-600" role="alert">{error}</p>}

      {(view === "start" || view === "password") && (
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
