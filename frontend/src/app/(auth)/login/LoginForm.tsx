"use client";

import React, { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Mail, Loader2, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/safe-redirect";

export default function LoginForm() {
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"));
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(
    searchParams.get("error") ? "That sign-in link is invalid or has expired. Try again." : null
  );

  const redirectTo = () =>
    `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  const sendMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus("sending");
    const { error } = await createClient().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo() },
    });
    if (error) {
      setError(error.message);
      setStatus("idle");
    } else {
      setStatus("sent");
    }
  };

  const signInWith = async (provider: "google" | "github") => {
    setError(null);
    const { error } = await createClient().auth.signInWithOAuth({
      provider,
      options: { redirectTo: redirectTo() },
    });
    if (error) setError(error.message);
  };

  return (
    <div className="w-full max-w-[400px]">
      <h1 className="font-display text-headline text-slate-950">Sign in to Trackr</h1>
      <p className="mt-2 text-sm text-slate-600">New here? The same link creates your account.</p>

      {status === "sent" ? (
        <div className="fade-in mt-8 flex gap-3 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800" role="status">
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />
          <p>
            Check <strong>{email}</strong> for a sign-in link.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-8 space-y-2">
            {(["google", "github"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => signInWith(p)}
                className="press h-12 w-full rounded-full bg-surface px-4 text-sm font-medium text-slate-900 shadow-sm hover:bg-slate-50"
              >
                Continue with {p === "google" ? "Google" : "GitHub"}
              </button>
            ))}
          </div>

          <div className="my-6 flex items-center gap-3 text-xs text-slate-500">
            <span className="h-px flex-1 bg-slate-200" />
            or
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <form onSubmit={sendMagicLink}>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@school.ca"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-12 w-full border-0 border-b border-slate-300 bg-transparent px-0 text-base text-slate-950 placeholder:text-slate-400 transition-colors focus:border-slate-950 focus:outline-none focus:ring-0"
            />
            <button
              type="submit"
              disabled={status === "sending"}
              className="press mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-slate-950 px-4 text-sm font-medium text-slate-50 hover:bg-slate-800 disabled:opacity-60"
            >
              {status === "sending" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Mail className="h-4 w-4" aria-hidden />
              )}
              Email me a sign-in link
            </button>
          </form>
        </>
      )}

      {error && (
        <p className="mt-4 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
