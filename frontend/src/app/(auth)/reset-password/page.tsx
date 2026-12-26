"use client";

import React, { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { MIN_PASSWORD } from "@/lib/auth/password";

// Reached from the reset email through /auth/callback, which has already signed the person in.
export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password });
    if (error) { setError(error.message); setBusy(false); return; }
    window.location.assign("/home");
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[400px] flex-col justify-center px-4">
      <h1 className="font-display text-headline text-slate-950">Choose a new password</h1>
      <form onSubmit={submit} className="mt-8">
        <label htmlFor="password" className="block text-sm font-medium text-slate-700">New password</label>
        <input id="password" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)}
          className="h-12 w-full border-0 border-b border-slate-300 bg-transparent px-0 text-base text-slate-950 focus:border-slate-950 focus:outline-none focus:ring-0" />
        <button type="submit" disabled={busy} className="press mt-6 flex h-12 w-full items-center justify-center rounded-full bg-slate-950 px-4 text-sm font-medium text-slate-50 hover:bg-slate-800 disabled:opacity-60">Save password</button>
        {error && <p className="mt-4 text-sm text-red-600" role="alert">{error}</p>}
      </form>
    </main>
  );
}
