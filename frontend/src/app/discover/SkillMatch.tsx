import Link from "next/link";
import { Check } from "lucide-react";
import { MatchBadge } from "@/components/MatchBadge";
import type { DiscoveredJob } from "@/types";

function Skills({ label, skills, have }: { label: string; skills: string[]; have: Set<string> | null }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-slate-500">
        {label}
        {have && <span className="font-normal"> · {skills.filter((s) => have.has(s)).length} of {skills.length} on your resume</span>}
      </p>
      <ul className="flex flex-wrap gap-1.5" aria-label={`${label} skills`}>
        {skills.map((s) => {
          const on = have?.has(s);
          return (
            <li
              key={s}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs ${
                on
                  ? "bg-emerald-50 font-medium text-emerald-800"
                  : have
                    ? "text-slate-500 ring-1 ring-inset ring-slate-200"
                    : "bg-slate-100 text-slate-700"
              }`}
            >
              {on && <Check className="h-3 w-3" aria-label="On your resume" />}
              {s}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The job's skills split into required and nice-to-have, marked against the viewer's resume when we know it. */
export function SkillMatch({ job, signedIn }: { job: DiscoveredJob; signedIn: boolean }) {
  const skills = job.skills ?? [];
  if (!skills.length) return null;
  const preferred = new Set(job.skills_preferred ?? []);
  const required = skills.filter((s) => !preferred.has(s));
  const have = job.match_have ? new Set(job.match_have) : null;

  return (
    <section aria-labelledby="skill-match" className="space-y-3">
      <div className="flex items-center gap-2">
        <h2 id="skill-match" className="text-sm font-semibold text-slate-900">{have ? "How you match" : "Skills mentioned"}</h2>
        {job.match_percent != null && <MatchBadge percent={job.match_percent} />}
      </div>
      {required.length > 0 && <Skills label={preferred.size ? "Required" : "Skills"} skills={required} have={have} />}
      {preferred.size > 0 && <Skills label="Nice to have" skills={[...preferred]} have={have} />}
      {have && preferred.size > 0 && required.length > 0 && (
        <p className="text-xs text-slate-500">Required skills count twice as much as nice-to-haves in your score.</p>
      )}
      {signedIn && !have && (
        <p className="text-xs text-slate-500">
          <Link href="/resume" className="font-medium text-accent hover:underline">Add your skills to your resume</Link> to see how you match.
        </p>
      )}
    </section>
  );
}
