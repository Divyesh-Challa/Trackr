import { Bell, ClipboardList, Gauge, Medal, Puzzle, Brain, Gift, User, type LucideIcon } from "lucide-react";

export type SettingsSection = { slug: string; label: string; title: string; description: string; icon: LucideIcon };

export const SECTIONS: SettingsSection[] = [
  { slug: "account", label: "Account", title: "Account", description: "Your name, school and targets set your default filters. Export or delete your data here.", icon: User },
  { slug: "answers", label: "Application answers", title: "Application answers", description: "Address, work authorization and logistics, used to fill application forms.", icon: ClipboardList },
  { slug: "alerts", label: "Alerts & digest", title: "Alerts & digest", description: "How Trackr tells you about new roles: push alerts and the daily email.", icon: Bell },
  { slug: "memory", label: "What Trackr remembers", title: "What Trackr remembers", description: "Facts Scout and the apply kit use. Edit or delete any of them.", icon: Brain },
  { slug: "extension", label: "Extension & API", title: "Extension & API", description: "Tokens for the autofill extension and for your AI assistant.", icon: Puzzle },
  { slug: "referrals", label: "Referrals", title: "Referrals", description: "Invite a friend and you both get a month of Pro.", icon: Gift },
  { slug: "leaderboard", label: "Leaderboard", title: "Leaderboard", description: "Join the weekly streak board with a handle. Only the handle and counts show.", icon: Medal },
  { slug: "plan", label: "Plan & usage", title: "Plan & usage", description: "Your plan and what you've used of this month's AI allowance.", icon: Gauge },
];
