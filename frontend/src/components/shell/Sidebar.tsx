"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import type { User } from "@supabase/supabase-js";
import { ArrowRight, LogIn, LogOut, PanelLeft, Sparkles, type LucideIcon } from "lucide-react";
import { springs } from "@/lib/motion-tokens";
import { EXTRAS, FEED, PRACTICE, PROFILE, WORK, isActive } from "./nav";

const itemClass =
  "relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150";

function Item({ href, label, icon: Icon, active }: { href: string; label: string; icon: LucideIcon; active: boolean }) {
  return (
    <Link href={href} title={label} aria-current={active ? "page" : undefined} className={`${itemClass} ${active ? "text-slate-950" : "text-slate-600 hover:bg-slate-900/[0.05] hover:text-slate-950"}`}>
      {active && <motion.span layoutId="sidebar-pill" transition={springs.glide} className="absolute inset-0 -z-10 rounded-lg bg-surface shadow-sm" />}
      <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? "text-slate-950" : "text-slate-500"}`} aria-hidden />
      <span className="sb-label truncate">{label}</span>
    </Link>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => (
  <p className="sb-label px-2.5 pb-1 pt-4 text-[11px] font-medium text-slate-500">{children}</p>
);

// Collapsed state lives on <html data-sidebar>, set before first paint by the layout's script, so it never flashes.
function toggleCollapsed() {
  const root = document.documentElement;
  const next = root.dataset.sidebar === "collapsed" ? "" : "collapsed";
  if (next) root.dataset.sidebar = next;
  else delete root.dataset.sidebar;
  try {
    localStorage.setItem("sidebar", next);
  } catch {}
}

/** The app's left rail on tablets and up: where you work, Scout, then your account and plan at the foot. */
export default function Sidebar({
  user,
  known,
  pro,
  scout,
  scoutOpen,
  onScout,
}: {
  user: User | null;
  known: boolean;
  pro: boolean;
  scout: boolean;
  scoutOpen: boolean;
  onScout: () => void;
}) {
  const pathname = usePathname();

  return (
    <aside className="app-sidebar sticky top-0 hidden h-screen shrink-0 flex-col bg-background px-3 pb-3 transition-[width] duration-200 ease-out motion-reduce:transition-none md:flex">
      <div className="flex h-14 items-center justify-between gap-2 px-1">
        <Link href={user ? "/home" : "/"} aria-label="Trackr home" className="sb-label font-wordmark text-2xl font-medium leading-none text-slate-900 transition-colors hover:text-accent">
          trackr
        </Link>
        <button type="button" onClick={toggleCollapsed} aria-label="Collapse or expand the sidebar" title="Collapse sidebar" className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-900/[0.04] hover:text-slate-900">
          <PanelLeft className="h-[18px] w-[18px]" aria-hidden />
        </button>
      </div>

      <nav aria-label="Main" className="flex flex-1 flex-col overflow-y-auto">
        {user ? (
          <>
            <Label>Your search</Label>
            <div className="space-y-0.5">
              {WORK.map((l) => (
                <Item key={l.href} {...l} active={isActive(pathname, l.href)} />
              ))}
              {scout && (
                <button type="button" onClick={onScout} aria-pressed={scoutOpen} title="Scout" className={`${itemClass} w-full text-slate-600 hover:bg-slate-900/[0.04] hover:text-slate-900`}>
                  <Sparkles className="h-[18px] w-[18px] shrink-0 text-accent" aria-hidden />
                  <span className="sb-label flex-1 text-left">Scout</span>
                  <span className="sb-label rounded-full bg-blue-50 px-1.5 text-[10px] font-semibold text-accent">AI</span>
                </button>
              )}
            </div>
            <Label>Account</Label>
            <div className="space-y-0.5">
              <Item {...PROFILE} active={isActive(pathname, PROFILE.href)} />
              <Item {...PRACTICE} active={isActive(pathname, PRACTICE.href)} />
              {EXTRAS.map((l) => (
                <Item key={l.href} {...l} active={isActive(pathname, l.href)} />
              ))}
            </div>
          </>
        ) : (
          <div className="space-y-0.5 pt-2">
            {[FEED, ...EXTRAS].map((l) => (
              <Item key={l.href} {...l} active={isActive(pathname, l.href)} />
            ))}
          </div>
        )}
      </nav>

      {known && !user && (
        <div className="sb-label rounded-xl bg-surface p-3 shadow-sm">
          <p className="text-[13px] font-semibold text-slate-900">Track every application</p>
          <p className="mt-0.5 text-xs text-slate-600">Save roles, get alerts and use Scout. Free.</p>
          <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[13px] font-medium text-accent-ink transition hover:bg-accent-hover">
            <LogIn className="h-4 w-4" aria-hidden /> Sign in
          </Link>
        </div>
      )}

      {user && (
        <div className="space-y-2">
          {!pro && (
            <Link href="/pricing" className="sb-label group block rounded-xl bg-surface p-3 shadow-sm transition hover:shadow-md">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900">
                <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden /> Try Pro free for 7 days
              </p>
              <p className="mt-0.5 text-xs text-slate-600">Instant alerts and every AI tool.</p>
              <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-accent">
                See plans <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
            </Link>
          )}
          <div className="flex items-center gap-2 rounded-lg px-1.5 py-1">
            <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-200 text-xs font-semibold uppercase text-slate-700">
              {user.email?.[0] ?? "?"}
            </span>
            <div className="sb-label min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-slate-900" title={user.email ?? undefined}>{user.email}</p>
              <p className="text-[11px] text-slate-500">{pro ? "Pro" : "Free plan"}</p>
            </div>
            <form action="/auth/signout" method="post" className="sb-label">
              <button type="submit" aria-label="Sign out" title="Sign out" className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-900/[0.04] hover:text-slate-900">
                <LogOut className="h-4 w-4" aria-hidden />
              </button>
            </form>
          </div>
        </div>
      )}
    </aside>
  );
}
