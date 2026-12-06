"use client";

import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createClient } from "./supabase/client";

/** The signed-in user (null when signed out) and whether that's known yet, kept in sync with auth changes. */
export function useUser() {
  const [user, setUser] = useState<User | null>(null);
  const [known, setKnown] = useState(false);
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user);
      setKnown(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
      setKnown(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return { user, known };
}
