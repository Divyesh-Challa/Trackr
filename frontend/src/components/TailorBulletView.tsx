/** One bullet beside its rewrite and the reason. The onboarding Tailor step and the landing page share it. */
export function TailorBulletView({ source, rewrite, note }: { source: string; rewrite: string; note: string }) {
  return (
    <div className="space-y-2 rounded-xl shadow-sm p-4 text-sm">
      <div>
        <p className="font-mono text-xs uppercase tracking-wide text-slate-500">Your bullet</p>
        <p data-testid="tailor-source" className="mt-1 text-slate-800">{source}</p>
      </div>
      <div>
        <p className="font-mono text-xs uppercase tracking-wide text-slate-500">Tailored</p>
        <p data-testid="tailor-rewrite" className="mt-1 font-medium text-slate-900">{rewrite}</p>
      </div>
      <p className="text-slate-600">{note}</p>
    </div>
  );
}
