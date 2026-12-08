"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Phones see the section list (rendered by the layout); wider screens go straight to Account.
export default function SettingsIndex() {
  const router = useRouter();
  useEffect(() => {
    if (window.matchMedia("(min-width: 768px)").matches) router.replace("/settings/account");
  }, [router]);
  return null;
}
