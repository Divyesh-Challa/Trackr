"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { SECTIONS } from "./sections";

/** Left list on desktop; on phones it is the /settings page itself and each section is a pushed page. */
export default function SettingsNav() {
  const pathname = usePathname();
  const index = pathname === "/settings";
  return (
    <nav aria-label="Settings sections" className={index ? "" : "hidden md:block"}>
      <h1 className={`mb-3 text-2xl font-medium tracking-tight text-slate-950 ${index ? "md:sr-only" : "hidden"}`}>Settings</h1>
      <ul className="divide-y divide-slate-200 rounded-xl bg-surface shadow-sm md:space-y-0.5 md:divide-y-0 md:rounded-none md:bg-transparent md:shadow-none">
        {SECTIONS.map((s) => {
          const active = pathname === `/settings/${s.slug}`;
          return (
            <li key={s.slug}>
              <Link
                href={`/settings/${s.slug}`}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 px-4 py-3 text-sm md:rounded-lg md:px-3 md:py-2 ${
                  active ? "bg-slate-100 font-medium text-slate-950" : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                <s.icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                <span className="flex-1">{s.label}</span>
                <ChevronRight className="h-4 w-4 text-slate-400 md:hidden" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
