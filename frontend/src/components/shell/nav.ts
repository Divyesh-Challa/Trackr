import { BookOpen, Compass, FileText, House, Layers, MessagesSquare, Sparkles, User } from "lucide-react";
import type { PaletteLink } from "../CommandPalette";

/** Routes that render inside the app shell (sidebar + top bar) instead of the marketing header and footer. */
export const APP_PREFIXES = ["/home", "/discover", "/board", "/resume", "/practice", "/profile"];

export const isAppRoute = (pathname: string) => APP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
export const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export const FEED: PaletteLink = { href: "/discover", label: "Feed", icon: Compass };
export const WORK: PaletteLink[] = [
  { href: "/home", label: "Home", icon: House },
  FEED,
  { href: "/board", label: "Tracker", icon: Layers },
  { href: "/resume", label: "Resume", icon: FileText },
];
/** Signed-in only, so it isn't in EXTRAS (which signed-out visitors also see). */
export const PRACTICE: PaletteLink = { href: "/practice", label: "Interview practice", icon: MessagesSquare };
export const PROFILE: PaletteLink = { href: "/profile", label: "Profile", icon: User };
export const EXTRAS: PaletteLink[] = [
  { href: "/guide", label: "Guide", icon: BookOpen },
  { href: "/pricing", label: "Pricing", icon: Sparkles },
];
