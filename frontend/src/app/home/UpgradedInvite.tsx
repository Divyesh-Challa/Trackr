"use client";

import { useEffect } from "react";
import { requestInvite } from "@/lib/invite-prompt";

/** On the return from checkout (/home?upgraded=1), asks the invite prompt to show once. */
export default function UpgradedInvite() {
  useEffect(() => {
    requestInvite({ moment: "upgraded", seenKey: "upgraded" });
  }, []);
  return null;
}
