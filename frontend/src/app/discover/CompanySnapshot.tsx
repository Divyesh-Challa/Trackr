import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CompanyLogo } from "@/components/CompanyLogo";
import type { Database } from "@/lib/supabase/database.types";

type Company = Database["public"]["Functions"]["company_profile"]["Returns"][number];

/** The job page's company card: real counts from company_profile, linking to the company's page. */
export function CompanySnapshot({ company }: { company: Company }) {
  const facts = [
    { label: "Open roles", value: company.open_count.toLocaleString() },
    { label: "Postings tracked", value: company.total_count.toLocaleString() },
    company.median_days_open != null && { label: "Typically open", value: `${company.median_days_open} days` },
  ].filter(Boolean) as { label: string; value: string }[];
  return (
    <section aria-labelledby="company-snapshot" className="space-y-4 rounded-xl shadow-sm bg-surface p-5">
      <div className="flex items-center gap-3">
        <CompanyLogo name={company.name} domain={company.domain} className="h-10 w-10" />
        <div className="min-w-0">
          <h2 id="company-snapshot" className="truncate text-sm font-semibold text-slate-900">{company.name}</h2>
          {company.domain && <p className="truncate text-xs text-slate-500">{company.domain}</p>}
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-2 lg:grid-cols-1">
        {facts.map((f) => (
          <div key={f.label} className="flex flex-col lg:flex-row lg:items-baseline lg:justify-between">
            <dt className="text-xs text-slate-500">{f.label}</dt>
            <dd className="text-sm font-medium text-slate-900">{f.value}</dd>
          </div>
        ))}
      </dl>
      <Link href={`/companies/${company.slug}`} className="inline-flex items-center gap-1 text-sm font-medium text-slate-950 underline-offset-2 hover:underline">
        Hiring history <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </section>
  );
}
