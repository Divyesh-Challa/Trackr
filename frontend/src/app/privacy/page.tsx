import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy policy | Trackr" };

const CONTACT = "divyeshchallavgr@gmail.com";

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="December 29, 2026">
      <p>
        Trackr is run by Divyesh Challa, an individual based in Canada. This policy explains what personal
        information Trackr collects, why, and the choices you have. It is written to meet Canada&apos;s
        Personal Information Protection and Electronic Documents Act (PIPEDA) and Quebec&apos;s Act respecting
        the protection of personal information in the private sector (Law 25).
      </p>
      <p>
        <strong>Person in Charge of Personal Information:</strong> Divyesh Challa, reachable at{" "}
        <a href={`mailto:${CONTACT}`}>{CONTACT}</a> for privacy questions, access or deletion requests, and
        complaints.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account details:</strong> your email address, and your name and profile picture if you sign in with Google or GitHub.</li>
        <li><strong>What you put in Trackr:</strong> your profile (school, graduation term, target roles and provinces), the applications you track, and their tasks, contacts, notes and status history.</li>
        <li><strong>Payment status</strong> if you subscribe to Pro. Card details go directly to Stripe; Trackr never sees or stores them.</li>
        <li><strong>Text you send to the AI tools</strong>, such as a job description, your resume bullets and questions you ask about a job. The Scout assistant also sends the skills from your resume, your target roles and provinces, a summary of your tracked applications (company, role, stage and dates) and a list of open jobs along with each message. Scout&apos;s search on the job board sends only what you type there. The AI tools are optional.</li>
        <li><strong>Feedback</strong> you choose to send us.</li>
        <li><strong>Survey answers:</strong> if you answer the short survey Trackr shows after your first week, we store your answers with your account to decide what to improve, and they&apos;re in your data export.</li>
        <li><strong>Technical data:</strong> anonymous page-view and performance statistics, and error reports when something breaks.</li>
        <li><strong>How you found Trackr and when you use it:</strong> when you sign up, the campaign tag or website of the link that first brought you here (for example &ldquo;reddit&rdquo;), and the dates you used Trackr while signed in. We use these only to see which channels work and whether Trackr stays useful, and they&apos;re in your data export.</li>
        <li><strong>Product events:</strong> a short log of what you do in Trackr, such as finishing the setup steps, saving a job, viewing pricing, starting a trial, or cancelling. We use it to see where people get stuck and to measure the cost of the AI tools. It stays in our own database, is never shared with advertisers, and is in your data export.</li>
      </ul>
      <p>
        Contacts you add to an application (a recruiter&apos;s name or email, for example) are personal information
        about someone else. Only add what they&apos;ve shared with you for your job search.
      </p>

      <h2>Why we use it</h2>
      <ul>
        <li>To run your account and show your applications back to you.</li>
        <li>To personalise the jobs feed with your profile.</li>
        <li>To process your Pro subscription.</li>
        <li>To generate the AI output you ask for.</li>
        <li>To fix bugs, keep the service secure, and prevent abuse.</li>
      </ul>
      <p>
        We don&apos;t sell your personal information or show you ads, and Trackr itself doesn&apos;t train AI models on
        your data. The AI tools send text to an outside provider, described below.
      </p>

      <h2>Who processes it for us</h2>
      <p>Trackr relies on these service providers, each bound by its own privacy and security commitments:</p>
      <ul>
        <li><strong>Supabase:</strong> database and sign-in. Data is stored in the United States (AWS us-east-1).</li>
        <li>
          <strong>Cloudflare:</strong> hosts Trackr, provides cookieless, anonymous web analytics (page views
          without cookies or a profile of you), and keeps our encrypted nightly database backups in a private R2 bucket.
        </li>
        <li>
          <strong>GitHub (Actions):</strong> runs the nightly backup, which encrypts the database dump on
          GitHub&apos;s runner before it is stored, and a monthly test that restores the latest backup to check it.
        </li>
        <li>
          <strong>PostHog (US region):</strong> product analytics: page views and a few actions, such as opening an
          apply link or starting checkout. It runs without cookies or browser storage, builds no profile of you, records
          no sessions, and receives no name, email or account id. Reports travel through Trackr&apos;s own domain.
        </li>
        <li><strong>Sentry:</strong> error reports with technical details about what broke and the page you were on. They don&apos;t include your name, email, cookies or what you typed.</li>
        <li><strong>Stripe:</strong> payments, if you subscribe.</li>
        <li>
          <strong>Google (Gemini API, paid tier):</strong> the AI tools, only for the text you send them. Trackr
          runs on Gemini&apos;s paid commercial tier, under which Google does not use your prompts or outputs to
          train or improve its models. Google keeps them for a limited time to detect abuse. The rest of
          Trackr works without the AI tools.
        </li>
        <li><strong>Google and GitHub:</strong> only if you choose to sign in with them.</li>
        <li><strong>Cloudflare:</strong> sends the email Trackr sends you, such as the trial-ending reminder and the daily digest with the postings in it. Turn the digest off in your profile or with the link in any digest.</li>
        <li><strong>Your browser&apos;s push service</strong> (for example Google, Apple or Mozilla): only if you turn on instant alerts. Each alert carries a posting&apos;s company, title and city, encrypted so the push service can&apos;t read it.</li>
      </ul>
      <p>
        Because some providers are outside Canada, your information may be processed in other countries
        and be accessible to their authorities under local law.
      </p>

      <h2>Job listings</h2>
      <p>
        Job postings come from public company job boards and community-maintained lists. They describe
        employers, not you, and each one links to the original posting.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep your information until you delete your account. Nightly encrypted database dumps are kept for
        14 days in private Cloudflare R2 storage, so deleted data disappears from all backups within 14 days.
        Error reports are kept for up to 90 days.
      </p>

      <h2>Your choices and rights</h2>
      <ul>
        <li><strong>Access:</strong> download everything Trackr stores about you from your Profile page.</li>
        <li><strong>Correction:</strong> edit your profile and applications at any time.</li>
        <li><strong>Deletion:</strong> delete your account from your Profile page. This removes your data immediately (backups within 14 days).</li>
        <li>
          <strong>Questions or complaints:</strong> email our Person in Charge of Personal Information at{" "}
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. If you&apos;re not satisfied, you can contact the{" "}
          <a href="https://www.priv.gc.ca/" target="_blank" rel="noopener noreferrer">
            Office of the Privacy Commissioner of Canada
          </a>{" "}
          or, in Quebec, the{" "}
          <a href="https://www.cai.gouv.qc.ca/" target="_blank" rel="noopener noreferrer">
            Commission d&apos;acc&egrave;s &agrave; l&apos;information du Qu&eacute;bec
          </a>.
        </li>
      </ul>

      <h2>Cookies</h2>
      <p>
        Trackr sets only its own cookies, never advertising or third-party ones: to keep you signed in, to remember
        an invite code or the link that brought you here until you sign up, and to record at most one active day per
        day. Page-view and product analytics, from Cloudflare and PostHog, are cookieless.
      </p>

      <h2>Security</h2>
      <p>
        Data is encrypted in transit and at rest. Each account&apos;s data is isolated at the database level, so
        no other user can read it. No system is perfectly secure; if a breach affects you, we&apos;ll tell you and
        report it as PIPEDA and Quebec&apos;s Law 25 require.
      </p>

      <h2>Children</h2>
      <p>Trackr is meant for post-secondary students and isn&apos;t directed at children under 13.</p>

      <h2>Changes</h2>
      <p>If this policy changes in a meaningful way, we&apos;ll update the date above and let account holders know.</p>
    </LegalPage>
  );
}
