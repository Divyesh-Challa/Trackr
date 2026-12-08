"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Old /profile#<section>-heading links land in the matching Settings section.
const TARGETS: Record<string, string> = {
  "alerts-heading": "alerts",
  "digest-heading": "alerts",
  "referral-heading": "referrals",
  "leaderboard-heading": "leaderboard",
  "memory-heading": "memory",
  "api-tokens-heading": "extension",
  "account-heading": "account",
};

export default function ProfileRedirect() {
  const router = useRouter();
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    const section = TARGETS[hash] ?? "account";
    router.replace(`/settings/${section}${TARGETS[hash] ? `#${hash}` : ""}`);
  }, [router]);
  return null;
}
