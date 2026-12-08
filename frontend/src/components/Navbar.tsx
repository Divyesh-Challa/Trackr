"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Sparkles, LogIn, LogOut, Menu, Search, X } from "lucide-react";
import type { User as AuthUser } from "@supabase/supabase-js";
import { springs } from "../lib/motion-tokens";
import ThemeToggle from "./ThemeToggle";
import { openPalette } from "./CommandPalette";
import { EXTRAS, FEED, HOME, PROFILE, STAGES } from "./shell/nav";

/** The marketing header (landing, guide, pricing…); app pages use the sidebar in shell/Shell.tsx instead. */
export default function Navbar({ user, known: authKnown }: { user: AuthUser | null; known: boolean }) {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => setMenuOpen(false), [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  // Signed in, the nav is Home and the loop's four stages; everything else is in the palette and footer.
  const navItems = user
    ? [HOME, ...STAGES.map((st) => ({ href: st.tools[0].href, label: st.label, icon: st.icon })), PROFILE]
    : [FEED, { href: "/features", label: "Features", icon: Sparkles }, ...EXTRAS.filter((l) => l.href === "/blog" || l.href === "/pricing")];

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  const authControl = !authKnown ? null : user ? (
    <form action="/auth/signout" method="post">
      <button
        type="submit"
        title={user.email ?? undefined}
        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-900/5 hover:text-slate-900 active:scale-[0.97]"
      >
        <LogOut className="h-4 w-4" aria-hidden /> Sign out
      </button>
    </form>
  ) : (
    <Link
      href="/login"
      className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-sm font-medium text-accent-ink shadow-sm transition hover:bg-accent-hover active:scale-[0.97]"
    >
      <LogIn className="h-4 w-4" aria-hidden /> Sign in
    </Link>
  );

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-slate-900/[0.06] bg-background/75 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-14 max-w-[1720px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-8">
            <Link
              href={user ? "/home" : "/"}
              aria-label="Trackr home"
              className="font-wordmark text-2xl font-medium leading-none text-slate-900 transition-colors hover:text-accent"
            >
              trackr
            </Link>

            <nav aria-label="Main" className="relative hidden items-center gap-1 md:flex">
              {navItems.map(({ href, label }) => {
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex items-center rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                      active ? "text-slate-900" : "text-slate-600 hover:bg-slate-900/5 hover:text-slate-900"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="nav-pill"
                        className="absolute inset-0 -z-10 rounded-full bg-surface shadow-sm"
                        transition={springs.glide}
                      />
                    )}
                    {label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="hidden items-center gap-2 md:flex">
            <button
              type="button"
              onClick={openPalette}
              className="inline-flex h-9 w-56 items-center gap-2 rounded-full bg-surface px-3.5 text-sm text-slate-500 shadow-sm transition hover:text-slate-700 lg:w-64"
            >
              <Search className="h-4 w-4" aria-hidden />
              <span className="flex-1 text-left">Search or jump to…</span>
              <kbd className="rounded-md bg-slate-100 px-1.5 text-[11px] font-medium text-slate-600">⌘K</kbd>
            </button>
            <ThemeToggle />
            {authControl}
          </div>

          <div className="flex items-center gap-1 md:hidden">
            <button
              type="button"
              onClick={openPalette}
              aria-label="Search or jump to"
              className="rounded-full p-2 text-slate-700 hover:bg-slate-900/5"
            >
              <Search className="h-5 w-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              className="rounded-full p-2 text-slate-700 hover:bg-slate-900/5"
            >
              {menuOpen ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {menuOpen && (
            <motion.nav
              id="mobile-menu"
              aria-label="Main"
              initial={{ opacity: 0, y: reduce ? 0 : -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : -8 }}
              transition={springs.snappy}
              className="border-t border-slate-900/[0.06] px-4 pb-4 pt-2 md:hidden"
            >
              <ul className="space-y-1">
                {navItems.map(({ href, label, icon: Icon }) => (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={isActive(href) ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-xl px-3 py-3 text-[15px] font-medium ${
                        isActive(href) ? "bg-surface text-slate-900 shadow-sm" : "text-slate-700 hover:bg-slate-900/5"
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden />
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center gap-2 border-t border-slate-200 pt-3">
                <ThemeToggle />
                {authControl}
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

    </>
  );
}
