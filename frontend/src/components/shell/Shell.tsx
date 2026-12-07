"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "framer-motion";
import { LogIn, Search, Sparkles } from "lucide-react";
import { useAiStatus } from "@/lib/use-ai-status";
import { useUser } from "@/lib/use-user";
import { springs } from "@/lib/motion-tokens";
import Navbar from "../Navbar";
import SiteFooter from "../SiteFooter";
import PageTransition from "../PageTransition";
import ThemeToggle from "../ThemeToggle";
import CommandPalette, { openPalette } from "../CommandPalette";
import { Assistant } from "../Assistant";
import Sidebar from "./Sidebar";
import { EXTRAS, FEED, PRACTICE, PROFILE, WORK, isActive, isAppRoute } from "./nav";

/**
 * Picks the frame for a page by its path, so the layout never flips after auth loads: marketing pages get the
 * header and footer, app pages a sidebar, a slim top bar and the Scout rail.
 */
export default function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const { user, known } = useUser();
  const [scoutOpen, setScoutOpen] = useState(false);
  const app = isAppRoute(pathname);

  const { data: ai } = useAiStatus(Boolean(user));
  const scout = Boolean(user && ai?.enabled && ai.allowed);
  const toggleScout = useCallback(() => setScoutOpen((o) => !o), []);

  // Phones: the tab bar folds to icons while reading down and opens again on any scroll up.
  const { scrollY } = useScroll();
  const [compact, setCompact] = useState(false);
  const anchor = useRef(0);
  useMotionValueEvent(scrollY, "change", (y) => {
    const d = y - anchor.current;
    if (y < 64 || d < -24) setCompact(false);
    else if (d > 24) setCompact(true);
    else return;
    anchor.current = y;
  });

  // Anything can open Scout (the feed's Scout bar, the palette); ⌘J toggles it.
  useEffect(() => {
    const onOpen = () => setScoutOpen(true);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setScoutOpen((o) => !o);
      }
    };
    window.addEventListener("scout:open", onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scout:open", onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const links = user ? [...WORK, PRACTICE, PROFILE, ...EXTRAS] : [FEED, ...EXTRAS];
  const tabs = [...WORK, PROFILE];

  return (
    <>
      {app ? (
        <div className="flex min-h-screen w-full">
          <Sidebar user={user} known={known} pro={Boolean(ai?.pro)} scout={scout} scoutOpen={scoutOpen} onScout={toggleScout} />
          {/* Tablets up: the page sits in one white working panel on the grey ground (the sidebar stays on the ground). */}
          <div className="flex min-w-0 flex-1 flex-col bg-surface md:my-2 md:mr-2 md:rounded-xl md:shadow-sm">
            <header className="glass sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-slate-200 bg-surface/85 px-4 backdrop-blur-xl backdrop-saturate-150 sm:px-6 md:rounded-t-xl">
              <Link href={user ? "/home" : "/"} aria-label="Trackr home" className="font-wordmark text-xl font-semibold text-slate-900 md:hidden">
                trackr
              </Link>
              <button
                type="button"
                onClick={openPalette}
                className="ml-auto inline-flex h-9 items-center gap-2 rounded-lg bg-surface px-3 text-sm text-slate-500 shadow-sm transition hover:text-slate-800 md:ml-0 md:w-80 md:bg-slate-50 md:px-3"
              >
                <Search className="h-4 w-4" aria-hidden />
                <span className="hidden flex-1 text-left md:inline">Search roles, companies or pages…</span>
                <span className="sr-only md:hidden">Search or jump to</span>
                <kbd className="hidden rounded-md bg-slate-100 px-1.5 text-[11px] font-medium text-slate-600 md:inline">⌘K</kbd>
              </button>
              <div className="flex items-center gap-1 md:ml-auto">
                <ThemeToggle />
                {scout && (
                  <button
                    type="button"
                    onClick={toggleScout}
                    aria-pressed={scoutOpen}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-1.5 text-sm font-medium text-slate-50 transition hover:bg-slate-800 active:scale-[0.97]"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden />
                    <span className="max-sm:sr-only">Ask Scout</span>
                    <kbd className="hidden rounded bg-slate-50/20 px-1 text-[10px] font-medium lg:inline">⌘J</kbd>
                  </button>
                )}
                {known && !user && (
                  <Link
                    href={`/login?next=${encodeURIComponent(pathname)}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-sm font-medium text-accent-ink shadow-sm transition hover:bg-accent-hover md:hidden"
                  >
                    <LogIn className="h-4 w-4" aria-hidden /> Sign in
                  </Link>
                )}
              </div>
            </header>
            <main className="w-full min-w-0 flex-1 px-4 py-6 sm:px-6">
              <div className="mx-auto w-full max-w-[1480px]">
                <PageTransition>{children}</PageTransition>
              </div>
            </main>
          </div>

          {/* Phones: the places people work live in a floating tab bar. */}
          {user && (
            <nav
              id="tab-bar"
              aria-label="Sections"
              data-compact={compact}
              className="glass group fixed inset-x-3 bottom-3 z-40 rounded-2xl bg-surface/75 p-1.5 shadow-xl ring-1 ring-slate-900/5 backdrop-blur-xl backdrop-saturate-150 md:hidden"
            >
              <ul className="grid grid-cols-5">
                {tabs.map(({ href, label, icon: Icon }) => {
                  const active = isActive(pathname, href);
                  return (
                    <li key={href}>
                      <motion.div whileTap={reduce ? undefined : { scale: 0.92 }} transition={springs.tap}>
                        <Link
                          href={href}
                          aria-current={active ? "page" : undefined}
                          className={`relative flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium ${active ? "text-accent" : "text-slate-600"}`}
                        >
                          {active && <motion.span layoutId="tab-pill" transition={springs.glide} className="absolute inset-0 -z-10 rounded-xl bg-slate-100" />}
                          <Icon className="h-5 w-5" aria-hidden />
                          <span className="max-h-4 overflow-hidden transition-[max-height,opacity] duration-300 ease-out group-data-[compact=true]:max-h-0 group-data-[compact=true]:opacity-0 motion-reduce:transition-none">
                            {label}
                          </span>
                        </Link>
                      </motion.div>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}
        </div>
      ) : pathname === "/" ? (
        // The landing draws its own header and footer (app/Landing.tsx).
        <div className="w-full flex-1 overflow-x-clip">{children}</div>
      ) : (
        <>
          <Navbar user={user} known={known} />
          <main className="mx-auto w-full max-w-[1720px] flex-1 overflow-x-clip px-4 py-6 sm:px-6">
            <PageTransition>{children}</PageTransition>
          </main>
          <SiteFooter />
        </>
      )}
      {scout && <Assistant open={scoutOpen} onClose={() => setScoutOpen(false)} />}
      <CommandPalette links={links} signedIn={Boolean(user)} />
    </>
  );
}
