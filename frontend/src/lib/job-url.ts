// Recognizes postings on the ATS platforms whose public APIs we can read. Mirrors canonicalKey in
// supabase/functions/_shared/ingest/normalize.ts so a pasted link matches a row in the jobs feed.

export type AtsRef =
  | { ats: "greenhouse"; slug: string | null; id: string; canonical: string }
  | { ats: "lever"; slug: string; id: string; canonical: string }
  | { ats: "ashby"; slug: string; id: string; canonical: string };

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const SLUG = /^[a-z0-9][a-z0-9._-]{0,80}$/i;

export function parseJobUrl(raw: string): AtsRef | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const segs = url.pathname.split("/").filter(Boolean);

  // Company sites embed Greenhouse with ?gh_jid=; the embedded form itself is /embed/job_app?token=.
  const ghJid = url.searchParams.get("gh_jid") ?? (host.endsWith("greenhouse.io") ? url.searchParams.get("token") : null);
  if (ghJid && /^\d{4,20}$/.test(ghJid)) {
    const slug = host.endsWith("greenhouse.io") ? (url.searchParams.get("for") ?? segs[0] ?? null) : null;
    return { ats: "greenhouse", slug: slug && SLUG.test(slug) ? slug.toLowerCase() : null, id: ghJid, canonical: `greenhouse:${ghJid}` };
  }
  if (host.endsWith("greenhouse.io")) {
    const m = url.pathname.match(/\/jobs\/(\d{4,20})/);
    const slug = segs[0];
    if (m && slug && SLUG.test(slug)) {
      return { ats: "greenhouse", slug: slug.toLowerCase(), id: m[1], canonical: `greenhouse:${m[1]}` };
    }
  }
  if (host === "jobs.lever.co") {
    const m = url.pathname.match(new RegExp(`^/([^/]+)/(${UUID})`, "i"));
    if (m && SLUG.test(m[1])) {
      const id = m[2].toLowerCase();
      return { ats: "lever", slug: m[1].toLowerCase(), id, canonical: `lever:${id}` };
    }
  }
  if (host === "jobs.ashbyhq.com") {
    const m = url.pathname.match(new RegExp(`^/([^/]+)/(${UUID})`, "i"));
    if (m && SLUG.test(decodeURIComponent(m[1]))) {
      const id = m[2].toLowerCase();
      return { ats: "ashby", slug: decodeURIComponent(m[1]), id, canonical: `ashby:${id}` };
    }
  }
  return null;
}

/**
 * The jobs.job_url_canonical a link would have: the ATS id when we recognize it, else host + path
 * without an /apply suffix. shortcut: drops the query string, unlike ingest; fine for ATS forms.
 */
export function jobCanonical(raw: string): string | null {
  const ref = parseJobUrl(raw);
  if (ref) return ref.canonical;
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const path = url.pathname.replace(/\/+$/, "");
    const workday = workdayCanonical(host, path);
    if (workday) return workday;
    return host + path.replace(/\/(apply|application)$/i, "");
  } catch {
    return null;
  }
}

/** ingest's workday:{tenant}:{requisition} key, also for the apply flow's /apply/applyManually pages. */
function workdayCanonical(host: string, path: string): string | null {
  const posting = path.replace(/\/apply(\/[^/]+)?$/i, "");
  let m: RegExpMatchArray | null;
  if (host.endsWith("myworkdayjobs.com") && (m = posting.match(/_([A-Za-z0-9-]+)$/))) return `workday:${host.split(".")[0]}:${m[1].toLowerCase()}`;
  if (host.endsWith("myworkdaysite.com") && (m = posting.match(/^\/(?:[a-z]{2}-[A-Z]{2}\/)?recruiting\/([^/]+)\/[^/]+\/job\/.*_([A-Za-z0-9-]+)$/))) {
    return `workday:${m[1].toLowerCase()}:${m[2].toLowerCase()}`;
  }
  return null;
}
