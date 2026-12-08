"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { Flame, LogIn, Search, Sparkles } from "lucide-react";
import { useAiStatus } from "@/lib/use-ai-status";
import { useUser } from "@/lib/use-user";
import { springs } from "@/lib/motion-tokens";
import Navbar from "../Navbar";
import SiteFooter from "../SiteFooter";
import PageTransition from "../PageTransition";
import ThemeToggle from "../ThemeToggle";
import CommandPalette, { openPalette } from "../CommandPalette";
import { Assistant } from "../Assistant";
import { loopCounts } from "@/app/actions/loop";
import { saveTimezone } from "@/lib/api";
import AccountMenu from "./AccountMenu";
import ScoutComposer from "./ScoutComposer";
import WelcomeTour from "./WelcomeTour";
import { StageTabs, ToolRow } from "./StageNav";
import { HOME, STAGES, isAppRoute, isActive, paletteLinks, stageFor } from "./nav";

/**
 * Picks the frame for a page by its path, so the layout never flips after auth loads: marketing pages get the
 * header and footer; app pages get one working panel whose top tabs are the loop (Find → Prep → Apply → Track),
 * the current stage's tools under them, Scout docked at the foot, and the Scout rail.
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

  // Real counts for the stage tabs; refreshed when the window regains focus (React Query's default).
  // Once per session: keep the saved timezone in step with this browser.
  useEffect(() => {
    if (!user) return;
    try {
      if (sessionStorage.getItem("trackr:tz")) return;
      sessionStorage.setItem("trackr:tz", "1");
    } catch {}
    void saveTimezone(user.id).catch(() => {});
  }, [user]);
  const { data: counts } = useQuery({ queryKey: ["loop-counts", user?.id], queryFn: () => loopCounts(), enabled: Boolean(user), staleTime: 60_000 });
  const tabs = [HOME, ...STAGES.map((st) => ({ href: st.tools[0].href, label: st.label, icon: st.icon, id: st.id }))];
  const stage = stageFor(pathname);

  return (
    <>
      {app ? (
        <div className="flex min-h-screen w-full flex-col bg-surface md:bg-background md:p-2">
          {/* Tablets up: the page sits in one white working panel on the grey ground. */}
          <div className="flex min-w-0 flex-1 flex-col bg-surface md:rounded-xl md:shadow-sm">
            <header className="glass sticky top-0 z-40 border-b border-slate-200 bg-surface/85 backdrop-blur-xl backdrop-saturate-150 md:top-2 md:rounded-t-xl">
              <div className="flex h-14 items-center gap-4 px-4 sm:px-6">
                <Link href={user ? "/home" : "/"} aria-label="Trackr home" className="font-wordmark text-xl font-semibold text-slate-900 transition-colors hover:text-accent md:text-2xl md:font-medium">
                  trackr
                </Link>
                <StageTabs signedIn={Boolean(user)} counts={counts} />
                <div className="ml-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={openPalette}
                    data-tour="search"
                    className="inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 lg:w-56 lg:bg-slate-50 lg:shadow-sm"
                  >
                    <Search className="h-4 w-4" aria-hidden />
                    <span className="hidden flex-1 text-left lg:inline">Search or jump to…</span>
                    <span className="sr-only lg:hidden">Search or jump to</span>
                    <kbd className="hidden rounded-md bg-slate-100 px-1.5 text-[11px] font-medium text-slate-600 lg:inline">⌘K</kbd>
                  </button>
                  <ThemeToggle />
                  {scout && (
                    <button
                      type="button"
                      onClick={toggleScout}
                      aria-pressed={scoutOpen}
                      data-tour="scout"
                      aria-label="Ask Scout"
                      title="Ask Scout (⌘J)"
                      className="grid h-9 w-9 place-items-center rounded-lg text-accent transition hover:bg-slate-100 md:hidden"
                    >
                      <Sparkles className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                  {counts?.streak ? (
                    <span title={`${counts.streak}-day streak`} className="inline-flex items-center gap-1 px-1.5 font-mono text-xs font-medium tabular-nums text-slate-700">
                      <Flame className="h-4 w-4 text-amber-600" aria-hidden />
                      {counts.streak}
                      <span className="sr-only">day streak</span>
                    </span>
                  ) : null}
                  {user ? (
                    <AccountMenu user={user} pro={Boolean(ai?.pro)} />
                  ) : (
                    known && (
                      <Link
                        href={`/login?next=${encodeURIComponent(pathname)}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-1.5 text-sm font-medium text-slate-50 transition hover:bg-slate-800"
                      >
                        <LogIn className="h-4 w-4" aria-hidden /> Sign in
                      </Link>
                    )
                  )}
                </div>
              </div>
            </header>
            <Suspense fallback={null}>
              <ToolRow />
            </Suspense>
            <main className="w-full min-w-0 flex-1 px-4 pb-28 pt-6 sm:px-6 md:pb-6">
              <div className="mx-auto w-full max-w-[1480px]">
                <PageTransition>{children}</PageTransition>
              </div>
            </main>
            {scout && <ScoutComposer />}
          </div>
          {user && <WelcomeTour userId={user.id} />}

          {/* Phones: Home and the four stages in a floating tab bar; the avatar menu holds everything else. */}
          {user && (
            <nav
              id="tab-bar"
              aria-label="Sections"
              data-compact={compact}
              className="glass group fixed inset-x-3 bottom-3 z-40 rounded-2xl bg-surface/75 p-1.5 shadow-xl ring-1 ring-slate-900/5 backdrop-blur-xl backdrop-saturate-150 md:hidden"
            >
              <ul className="grid grid-cols-5">
                {tabs.map(({ href, label, icon: Icon, ...t }) => {
                  const active = "id" in t ? stage?.id === t.id : isActive(pathname, href);
                  return (
                    <li key={href}>
                      <motion.div whileTap={reduce ? undefined : { scale: 0.92 }} transition={springs.tap}>
                        <Link
                          href={href}
                          data-tour={"id" in t ? t.id : undefined}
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
      <CommandPalette links={paletteLinks(Boolean(user))} signedIn={Boolean(user)} />
    </>
  );
}
