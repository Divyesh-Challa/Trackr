export function SourcesFooter() {
  return (
      <footer className="border-t border-slate-200 pt-4 text-xs text-slate-500">
        Listings come from public company job boards (Greenhouse, Lever, Ashby, Workable, SmartRecruiters,
        Recruitee) and the community lists{" "}
        <a className="underline" href="https://github.com/SimplifyJobs/Summer2027-Internships" target="_blank" rel="noopener noreferrer">
          SimplifyJobs/Summer2027-Internships
        </a>
        ,{" "}
        <a className="underline" href="https://github.com/negarprh/Canadian-Tech-Internships-2027" target="_blank" rel="noopener noreferrer">
          negarprh/Canadian-Tech-Internships-2027
        </a>{" "}
        and{" "}
        <a className="underline" href="https://github.com/Bobwillrule/Canadian-Internship-List" target="_blank" rel="noopener noreferrer">
          Bobwillrule/Canadian-Internship-List
        </a>
        . Every listing links to the original posting. Hiring companies&apos; boards are checked every 5 minutes, the rest every hour.
      </footer>
  );
}
