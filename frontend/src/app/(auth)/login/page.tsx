"use client";

import React, { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Mail, Loader2, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/safe-redirect";

function LoginForm() {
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
    <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-surface p-6 shadow-sm">
      <h1 className="text-xl font-semibold text-slate-900">Sign in to Trackr</h1>
      <p className="mt-1 text-sm text-slate-600">
        Track your internship applications in one place.
      </p>

      {status === "sent" ? (
        <div className="mt-6 flex gap-3 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800" role="status">
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />
          <p>
            Check <strong>{email}</strong> for a sign-in link.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-6 space-y-2">
            <button
              type="button"
              onClick={() => signInWith("google")}
              className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              Continue with Google
            </button>
            <button
              type="button"
              onClick={() => signInWith("github")}
              className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              Continue with GitHub
            </button>
          </div>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
            <span className="h-px flex-1 bg-slate-200" />
            or
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <form onSubmit={sendMagicLink} className="space-y-3">
            <label htmlFor="email" className="block text-sm font-medium text-slate-700">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
            <button
              type="submit"
              disabled={status === "sending"}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-60"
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

// Marketing mock, not live data: the loop tabs and a few made-up example roles.
const PREVIEW_ROWS = [
  { title: "Software Engineer Intern", company: "Example Co", facts: "Toronto · Summer 2027 · Hybrid" },
  { title: "Data Analyst Co-op", company: "Sample Labs", facts: "Vancouver · Fall 2027 · Remote" },
  { title: "Hardware Intern", company: "Demo Systems", facts: "Waterloo · Winter 2027 · On-site" },
];

function ProductPreview() {
  return (
    <div aria-hidden className="hidden flex-col justify-center gap-6 md:flex">
      <div>
        <p className="font-wordmark text-3xl font-medium text-slate-900">trackr</p>
        <p className="mt-2 max-w-sm text-lg text-slate-700">Find, prep, apply and track, in one loop.</p>
      </div>
      <div className="overflow-hidden rounded-xl bg-surface shadow-sm ring-1 ring-slate-300">
        <div className="flex gap-4 border-b border-slate-200 px-4 py-2.5 text-[13px] text-slate-600">
          {["Find", "Prep", "Apply", "Track"].map((t, i) => (
            <span key={t} className={i === 0 ? "border-b-2 border-accent font-medium text-slate-950" : ""}>{t}</span>
          ))}
        </div>
        <ul className="divide-y divide-slate-200">
          {PREVIEW_ROWS.map((r) => (
            <li key={r.title} className="px-4 py-3">
              <p className="text-sm font-medium text-slate-900">{r.title}</p>
              <p className="text-[13px] text-slate-700">{r.company}</p>
              <p className="text-xs text-slate-500">{r.facts}</p>
            </li>
          ))}
        </ul>
        <p className="border-t border-slate-200 px-4 py-2 font-mono text-[11px] text-slate-500">Example roles, for illustration</p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="mx-auto mt-8 grid w-full max-w-5xl items-center gap-10 md:mt-16 md:grid-cols-2">
      <ProductPreview />
      <div className="flex justify-center">
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
