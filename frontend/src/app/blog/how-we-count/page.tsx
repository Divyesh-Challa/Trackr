import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "How we count | Trackr",
  description: "Where Trackr's posting numbers come from, what they cover, and what they leave out.",
  alternates: { canonical: "/blog/how-we-count" },
};

export default function HowWeCount() {
  return (
    <LegalPage title="How we count" updated="December 2026">
      <p>Every number Trackr shows comes from postings we collected ourselves. Here&apos;s what that covers and what it doesn&apos;t.</p>
      <h2>Where postings come from</h2>
      <p>We read the public job boards of companies that hire in Canada (Greenhouse, Lever, Ashby and similar systems), plus a few public lists of student roles. Watched company boards are checked every few minutes and everything else hourly. We keep only tech internships, co-ops and new grad roles with a Canadian or remote-Canada location.</p>
      <h2>What we don&apos;t see</h2>
      <ul>
        <li>Roles posted only on school co-op portals, LinkedIn or Indeed.</li>
        <li>Companies whose job boards we don&apos;t check yet.</li>
        <li>Roles filled without a public posting.</li>
      </ul>
      <p>So our counts are a sample of the market, not all of it. Trends within our data are more reliable than the totals.</p>
      <h2>Open and closed</h2>
      <p>A posting is open while it&apos;s still on the company&apos;s board. If it&apos;s missing from two checks in a row, we mark it closed. &quot;Days open&quot; is the time between when we first and last saw it.</p>
      <h2>Speed</h2>
      <p>&quot;Seen N minutes after posting&quot; compares the time a company&apos;s board says a role went live with the time we first saw it. We only count companies we were already watching, and only boards that give an exact time.</p>
      <h2>Pay and eligibility</h2>
      <p>Pay is shown only when the posting states it. We don&apos;t estimate. Eligibility flags (citizenship, work permits, school enrolment) come from the posting&apos;s own wording.</p>
      <p>Spot something wrong? <Link href="/feedback">Tell us</Link>.</p>
    </LegalPage>
  );
}
