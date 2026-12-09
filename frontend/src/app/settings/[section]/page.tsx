import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ChevronLeft } from "lucide-react";
import ProfileForm from "@/components/ProfileForm";
import AccountSection from "@/components/AccountSection";
import AlertsSection from "@/components/AlertsSection";
import DigestSection from "@/components/DigestSection";
import MemorySection from "@/components/MemorySection";
import ApiTokensSection from "@/components/ApiTokensSection";
import ReferralSection from "@/components/ReferralSection";
import LeaderboardSection from "@/components/LeaderboardSection";
import PlanUsage from "../PlanUsage";
import { SECTIONS } from "../sections";

const linkClass = "flex items-center gap-2 text-sm font-medium text-slate-950 underline-offset-2 hover:underline";

function Body({ slug }: { slug: string }) {
  switch (slug) {
    case "account":
      return (
        <div className="space-y-8">
          <ProfileForm />
          <AccountSection />
        </div>
      );
    case "answers":
      return (
        <div className="space-y-4 text-sm text-slate-600">
          <p>
            These answers fill the contact, work authorization and logistics fields on application forms. Self-identification is
            optional and stays blank unless you fill it in.
          </p>
          <Link href="/onboarding?answers=1&next=/settings/answers" className={linkClass}>
            Edit application answers <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      );
    case "alerts":
      return (
        <div className="space-y-8">
          <AlertsSection />
          <DigestSection />
        </div>
      );
    case "memory":
      return <MemorySection />;
    case "extension":
      return (
        <div className="space-y-8">
          <ApiTokensSection />
          <ul className="space-y-2 border-t border-slate-200 pt-6">
            <li><Link href="/extension" className={linkClass}>Get the autofill extension <ArrowRight className="h-4 w-4" aria-hidden /></Link></li>
            <li><Link href="/mcp" className={linkClass}>Use Trackr in your AI assistant <ArrowRight className="h-4 w-4" aria-hidden /></Link></li>
          </ul>
        </div>
      );
    case "referrals":
      return <ReferralSection />;
    case "leaderboard":
      return <LeaderboardSection />;
    default:
      return <PlanUsage />;
  }
}

export default async function SettingsSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const s = SECTIONS.find((x) => x.slug === section);
  if (!s) notFound();
  return (
    <div className="space-y-6">
      <div>
        <Link href="/settings" className="mb-2 flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900 md:hidden">
          <ChevronLeft className="h-4 w-4" aria-hidden /> Settings
        </Link>
        <h1 className="font-display text-title text-slate-950">{s.title}</h1>
        <p className="mt-1 text-sm text-slate-600">{s.description}</p>
      </div>
      <div className="[&_section:first-child]:border-t-0 [&_section:first-child]:pt-0">
        <Body slug={s.slug} />
      </div>
    </div>
  );
}
