"use server";

import { createClient } from "@/lib/supabase/server";

/** Saves a fact Scout proposed, once the user approves it. */
export async function rememberFact(fact: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const text = fact.trim().slice(0, 300);
  if (text.length < 2) return { ok: false, error: "Nothing to remember." };
  const supabase = await createClient();
  const { error } = await supabase.from("user_memory").insert({ fact: text, source: "assistant" });
  return error ? { ok: false, error: error.code === "23514" ? error.message : "Couldn't save that. Try again." } : { ok: true };
}
