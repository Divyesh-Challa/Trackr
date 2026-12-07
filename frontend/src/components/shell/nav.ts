import {
  BarChart3,
  BookOpen,
  Building2,
  Compass,
  FileText,
  House,
  Layers,
  ListChecks,
  MessageSquare,
  MessagesSquare,
  MapPin,
  Newspaper,
  Plug,
  Puzzle,
  Sparkles,
  Tags,
  User,
  type LucideIcon,
} from "lucide-react";
import type { PaletteLink } from "../CommandPalette";

export type Badge = "AI" | "Pro" | "New";
export type Tool = PaletteLink & { badge?: Badge };
export type Stage = { id: "find" | "prep" | "apply" | "track"; label: string; icon: LucideIcon; tools: Tool[] };

/**
 * The feature map: Trackr's loop is the app's navigation. Each stage's tab opens its first tool, and the
 * row under the tabs lists the rest. Everything else (account, guides, pricing) is in the account menu and ⌘K.
 */
export const STAGES: Stage[] = [
  {
    id: "find",
    label: "Find",
    icon: Compass,
    tools: [
      { href: "/discover", label: "Feed", icon: Compass },
      { href: "/companies", label: "Companies", icon: Building2 },
    ],
  },
  {
    id: "prep",
    label: "Prep",
    icon: FileText,
    tools: [
      { href: "/resume", label: "Résumé", icon: FileText },
      { href: "/practice", label: "Interview practice", icon: MessagesSquare, badge: "New" },
    ],
  },
  {
    id: "apply",
    label: "Apply",
    icon: ListChecks,
    tools: [
      // Autofill and the MCP server are introduced on this page; their setup lives on Profile and /mcp.
      { href: "/apply", label: "Ready to apply", icon: ListChecks },
    ],
  },
  {
    id: "track",
    label: "Track",
    icon: Layers,
    tools: [
      { href: "/board", label: "Tracker", icon: Layers },
      { href: "/board?view=insights", label: "Insights", icon: BarChart3 },
    ],
  },
];

export const HOME: PaletteLink = { href: "/home", label: "Home", icon: House };
export const FEED = STAGES[0].tools[0];
export const PROFILE: PaletteLink = { href: "/profile", label: "Profile & settings", icon: User };
/** Autofill setup lives with the API tokens on the profile page until Settings gets its own page. */
export const AUTOFILL: Tool = { href: "/profile#api-tokens-heading", label: "Autofill extension", icon: Puzzle };
export const MCP: PaletteLink = { href: "/mcp", label: "Use Trackr in your AI assistant", icon: Plug };
export const EXTRAS: PaletteLink[] = [
  { href: "/blog", label: "Guides & reports", icon: Newspaper },
  { href: "/internships", label: "Internships by city", icon: MapPin },
  { href: "/roles", label: "Internships by role", icon: Tags },
  { href: "/guide", label: "How Trackr works", icon: BookOpen },
  { href: "/pricing", label: "Pricing", icon: Sparkles },
];
export const FEEDBACK: PaletteLink = { href: "/feedback", label: "Feedback", icon: MessageSquare };

/** Routes that render inside the app shell (stage tabs + working panel) instead of the marketing header and footer. */
export const APP_PREFIXES = ["/home", "/discover", "/board", "/resume", "/practice", "/apply", "/companies", "/profile"];

export const isAppRoute = (pathname: string) => APP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
export const isActive = (pathname: string, href: string) => {
  const path = href.split(/[?#]/)[0];
  return pathname === path || pathname.startsWith(`${path}/`);
};

/** The stage a page belongs to, so its tab stays lit on every tool in it (and on job pages under /discover). */
export const stageFor = (pathname: string) => STAGES.find((s) => s.tools.some((t) => isActive(pathname, t.href)));

/** The tool row marks one tool: a query-string tool (Insights) wins only when its query is present. */
export function activeTool(stage: Stage, pathname: string, search: string) {
  const exact = stage.tools.find((t) => t.href.includes("?") && t.href === `${pathname}?${search}`);
  return exact ?? stage.tools.find((t) => !t.href.includes("?") && isActive(pathname, t.href));
}

/** Everything ⌘K can jump to, for signed-in and signed-out visitors. */
export function paletteLinks(signedIn: boolean): PaletteLink[] {
  const tools = STAGES.flatMap((s) => s.tools);
  if (!signedIn) return [...STAGES[0].tools, ...EXTRAS];
  return [HOME, ...tools, AUTOFILL, MCP, PROFILE, ...EXTRAS, FEEDBACK];
}
