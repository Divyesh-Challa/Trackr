// URL identity, description cleanup, and stated-pay parsing.

import { decodeHTML } from "npm:entities@4.5.0";
import { markdownify } from "./markdown.ts";
import type { JobRecord, Salary } from "./models.ts";
import { pyLen, pyre, pyRound, pyStrip } from "./pyre.ts";

const TRACKING_PARAMS = pyre(
  "^(utm_.*|ref|referrer|source|src|gh_src|lever-origin|lever-source.*|" +
    "trk|trackingid|refid|mode|iis|iisn|ccuid|jobpipeline)$",
  "i",
);
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

// Employer career sites hosted on Eightfold: custom domain -> [Eightfold host, domain param].
export const EIGHTFOLD_DOMAINS: Record<string, [string, string]> = {
  "careers.qualcomm.com": ["qualcomm.eightfold.ai", "qualcomm.com"],
};

/** Python's html.unescape. */
export const unescapeHtml = (s: string): string => decodeHTML(s);

// --- urllib.parse equivalents -------------------------------------------------------------

export interface SplitUrl {
  scheme: string;
  netloc: string;
  path: string;
  query: string;
  fragment: string;
}

const USES_NETLOC = new Set([
  "", "ftp", "http", "gopher", "nntp", "telnet", "imap", "wais", "file", "mms", "https", "shttp", "snews",
  "prospero", "rtsp", "rtspu", "rsync", "svn", "svn+ssh", "sftp", "nfs", "git", "git+ssh", "ws", "wss",
]);

/** urllib.parse.urlsplit */
export function urlsplit(input: string): SplitUrl {
  let url = input.replace(/^[\x00-\x20]+/, "").replace(/[\t\r\n]/g, "");
  let scheme = "";
  const i = url.indexOf(":");
  if (i > 0 && /^[a-zA-Z]/.test(url[0]) && /^[a-zA-Z0-9+.-]+$/.test(url.slice(0, i))) {
    scheme = url.slice(0, i).toLowerCase();
    url = url.slice(i + 1);
  }
  let netloc = "";
  if (url.startsWith("//")) {
    let end = url.length;
    for (const c of "/?#") {
      const k = url.indexOf(c, 2);
      if (k >= 0 && k < end) end = k;
    }
    netloc = url.slice(2, end);
    url = url.slice(end);
  }
  let fragment = "";
  let query = "";
  const h = url.indexOf("#");
  if (h >= 0) {
    fragment = url.slice(h + 1);
    url = url.slice(0, h);
  }
  const q = url.indexOf("?");
  if (q >= 0) {
    query = url.slice(q + 1);
    url = url.slice(0, q);
  }
  return { scheme, netloc, path: url, query, fragment };
}

/** urllib.parse.urlunsplit */
export function urlunsplit(p: SplitUrl): string {
  let url = p.path;
  if (p.netloc || (p.scheme && USES_NETLOC.has(p.scheme) && url.slice(0, 2) !== "//")) {
    if (url && url[0] !== "/") url = "/" + url;
    url = "//" + (p.netloc || "") + url;
  }
  if (p.scheme) url = p.scheme + ":" + url;
  if (p.query) url = url + "?" + p.query;
  if (p.fragment) url = url + "#" + p.fragment;
  return url;
}

function unquote(s: string): string {
  if (!s.includes("%")) return s;
  const bytes: number[] = [];
  const enc = new TextEncoder();
  for (let i = 0; i < s.length;) {
    if (s[i] === "%" && /^[0-9a-fA-F]{2}$/.test(s.slice(i + 1, i + 3))) {
      bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 3;
    } else {
      const cp = s.codePointAt(i)!;
      const ch = String.fromCodePoint(cp);
      bytes.push(...enc.encode(ch));
      i += ch.length;
    }
  }
  return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
}

/** urllib.parse.parse_qsl(q, keep_blank_values=True) */
export function parseQsl(q: string, keepBlankValues = false): [string, string][] {
  const out: [string, string][] = [];
  for (const nv of q.split("&")) {
    if (!nv) continue;
    const eq = nv.indexOf("=");
    const name = eq < 0 ? nv : nv.slice(0, eq);
    const value = eq < 0 ? "" : nv.slice(eq + 1);
    if (!value && !keepBlankValues) continue;
    out.push([unquote(name.replaceAll("+", " ")), unquote(value.replaceAll("+", " "))]);
  }
  return out;
}

function quotePlus(s: string): string {
  let out = "";
  for (const b of new TextEncoder().encode(s)) {
    const c = String.fromCharCode(b);
    if (/[A-Za-z0-9_.\-~]/.test(c)) out += c;
    else if (c === " ") out += "+";
    else out += "%" + b.toString(16).toUpperCase().padStart(2, "0");
  }
  return out;
}

/** urllib.parse.urlencode for a list of pairs */
export const urlencode = (pairs: [string, string][]): string =>
  pairs.map(([k, v]) => `${quotePlus(k)}=${quotePlus(v)}`).join("&");

const removePrefix = (s: string, p: string) => (s.startsWith(p) ? s.slice(p.length) : s);
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// --- URL identity -------------------------------------------------------------------------

/** The posting URL without tracking parameters (what we link users to). */
export function cleanUrl(url: string): string {
  const parts = urlsplit(pyStrip(url));
  const query = parseQsl(parts.query, true).filter(([k]) => !TRACKING_PARAMS.test(k));
  return urlunsplit({ scheme: parts.scheme || "https", netloc: parts.netloc, path: parts.path, query: urlencode(query), fragment: "" });
}

/**
 * A stable identity for a posting, shared by every source that links to it.
 *
 * ATS job ids are globally unique, so "greenhouse:123" matches whether the link is to
 * boards.greenhouse.io, job-boards.greenhouse.io, or a company page with ?gh_jid=123.
 */
// Career sites whose URLs get a posting-id key. Only these hosts: other sites share the path shape
// but were keyed by host and path, and re-keying them would duplicate their stored postings. Keep in
// step with ingest/employer_sources.yaml (a test checks it) and with ingest/normalize.py.
export const SUCCESSFACTORS_HOSTS = new Set([
  "jobs.scotiabank.com", "jobs.rogers.com", "careers.bankofcanada.ca", "jobs.hydroone.com", "jobs.opg.com",
]);
export const PHENOM_HOSTS = new Set(["jobs.bell.ca", "careers.opentext.com", "careers.aircanada.com"]);

export function canonicalKey(url: string): string {
  const parts = urlsplit(pyStrip(url));
  const host = removePrefix(parts.netloc.toLowerCase(), "www.");
  let path = parts.path.replace(/\/+$/, "");
  const queryPairs = parseQsl(parts.query);
  const query = new Map(queryPairs);
  let m: RegExpExecArray | null;

  if (query.has("gh_jid")) return `greenhouse:${query.get("gh_jid")}`;
  if (host.endsWith("greenhouse.io") && (m = pyre(String.raw`/jobs/(\d+)`).exec(path))) return `greenhouse:${m[1]}`;
  if (host.endsWith("lever.co") && (m = pyre(`/(${UUID})`, "i").exec(path))) return `lever:${m[1].toLowerCase()}`;
  if (host.endsWith("ashbyhq.com") && (m = pyre(`/(${UUID})`, "i").exec(path))) return `ashby:${m[1].toLowerCase()}`;
  if (host.endsWith("workable.com") && (m = pyre("/j/([0-9A-Z]+)", "i").exec(path))) return `workable:${m[1].toUpperCase()}`;
  if (host.endsWith("smartrecruiters.com") && (m = pyre(String.raw`/(\d{6,})`).exec(path))) return `smartrecruiters:${m[1]}`;
  // Eightfold position ids are 12-digit and global, so qualcomm.eightfold.ai and its
  // custom domain careers.qualcomm.com resolve to the same posting.
  if ((host.endsWith("eightfold.ai") || host in EIGHTFOLD_DOMAINS) && (m = pyre(String.raw`/careers/job/(\d{12})$`).exec(path))) {
    return `eightfold:${m[1]}`;
  }
  if (host.endsWith("myworkdayjobs.com") && (m = pyre("_([A-Za-z0-9-]+)$").exec(path))) {
    return `workday:${host.split(".")[0]}:${m[1].toLowerCase()}`;
  }
  if (host.endsWith("myworkdaysite.com") && (m = pyre("^/(?:[a-z]{2}-[A-Z]{2}/)?recruiting/([^/]+)/[^/]+/job/.*_([A-Za-z0-9-]+)$").exec(path))) {
    return `workday:${m[1].toLowerCase()}:${m[2].toLowerCase()}`;
  }
  // SuccessFactors career sites (Scotiabank, Rogers...): /job/{City-Title-PROV}/{numeric id} (some employers add a sub-site prefix such as /MD); the id is stable, the slug is not.
  if (SUCCESSFACTORS_HOSTS.has(host) && (m = pyre("^(?:/[A-Za-z0-9_-]+)?/job/[^/]+/(\\d{6,})$").exec(path))) return `successfactors:${host}:${m[1]}`;
  // Phenom career sites (Bell, Air Canada...): /{country}/{lang}/job/{JOBSEQ}/{title slug}.
  if (PHENOM_HOSTS.has(host) && (m = pyre("^/[a-z]{2}/[a-z]{2}/job/([A-Za-z0-9]+)(?:/[^/]*)?$").exec(path))) return `phenom:${host}:${m[1].toUpperCase()}`;
  if (host.endsWith("recruitee.com") && (m = pyre("/o/([^/]+)").exec(path))) {
    return `recruitee:${host.split(".")[0]}:${m[1].toLowerCase()}`;
  }

  const kept = [...query.entries()].filter(([k]) => !TRACKING_PARAMS.test(k))
    .sort((a, b) => cmp(a[0], b[0]) || cmp(a[1], b[1]));
  path = path.replace(pyre("/(apply|application)$", "i"), "");
  return `${host}${path}` + (kept.length ? `?${urlencode(kept)}` : "");
}

// Hosts that serve many companies' job boards, so they say nothing about the employer.
const SHARED_HOSTS = [
  "greenhouse.io", "lever.co", "ashbyhq.com", "smartrecruiters.com", "workable.com", "recruitee.com",
  "eightfold.ai", "myworkdaysite.com", "icims.com", "bamboohr.com", "avature.net", "rippling.com", "careerpuck.com",
  "jobvite.com", "taleo.net", "successfactors.com", "oraclecloud.com", "breezy.hr", "linkedin.com",
  "indeed.com", "github.com", "forms.gle", "notion.site", "wellfound.com",
];
// Second-level labels under a country code (careers.example.co.uk -> example.co.uk).
const SLD = new Set(["co", "com", "org", "net", "gc", "on", "qc", "bc", "ab"]);

/**
 * The employer's own domain from an apply link, for its logo: careers.qualcomm.com ->
 * qualcomm.com, rbc.wd3.myworkdayjobs.com -> rbc.com. null for shared job-board hosts.
 */
export function domainFromUrl(url: string | null): string | null {
  if (!url) return null;
  const host = removePrefix(urlsplit(url).netloc.toLowerCase().split(":")[0], "www.");
  if (!host || !host.includes(".")) return null;
  if (host.endsWith(".myworkdayjobs.com")) return `${host.split(".")[0]}.com`; // Workday tenants are named after the company
  if (SHARED_HOSTS.some((h) => host === h || host.endsWith("." + h))) return null;
  const labels = host.split(".");
  const keep = labels.length >= 3 && labels[labels.length - 1].length === 2 && SLD.has(labels[labels.length - 2]) ? 3 : 2;
  return labels.slice(-keep).join(".");
}

/** Give every posting from a company the domain any of its postings revealed. */
export function fillCompanyDomains(records: JobRecord[]): void {
  const known = new Map<string, string>();
  for (const r of records) {
    const k = r.company_name.toLowerCase();
    if (r.company_domain && !known.has(k)) known.set(k, r.company_domain);
  }
  for (const r of records) r.company_domain = r.company_domain || known.get(r.company_name.toLowerCase()) || null;
}

export function htmlToMarkdown(raw: string | null | undefined, maxLen = 30_000): string | null {
  if (!raw || !pyStrip(raw)) return null;
  // Greenhouse returns entity-escaped HTML ("&lt;p&gt;").
  if (raw.includes("&lt;") && !raw.includes("<")) raw = unescapeHtml(raw);
  let md = markdownify(raw);
  md = md.replace(pyre(String.raw`\n\s*\n\s*\n+`, "g"), "\n\n").replaceAll(" ", " ");
  md = pyStrip(md);
  if (pyLen(md) < 40) return null;
  return md.length > maxLen ? [...md].slice(0, maxLen).join("") : md;
}

const AMOUNT = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k|K)?`;
const PAY_RANGE = pyre(
  String.raw`(?P<cur1>CA\$|C\$|US\$|\$)\s?${AMOUNT}\s*(?P<code1>CAD|USD)?\s*(?:-|–|—|to)\s*` +
    String.raw`(?:CA\$|C\$|US\$|\$)?\s?(?P<max>\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(?P<k2>k|K)?\s*` +
    String.raw`(?P<code2>CAD|USD)?\s*(?:per\s*/?|/|an|a)?\s*` +
    String.raw`(?:(?P<period>hourly|hour|hr|yearly|year|yr|annum|annually|monthly|month|mo)\b)?`,
  "gi",
);
const PERIODS: Record<string, string> = {
  hour: "hour", hourly: "hour", hr: "hour", year: "year", yearly: "year", yr: "year",
  annum: "year", annually: "year", month: "month", monthly: "month", mo: "month",
};
const SANE: Record<string, [number, number]> = { hour: [14, 200], month: [2_000, 25_000], year: [25_000, 400_000] };
// With no period written, a range counts only right after words like these ("Pay range: $54,600 - $103,350").
const PAY_HINT = pyre(String.raw`\b(pay|salary|compensation|wage|rate|remuneration|stipend)`, "gi");

const num = (value: string, k: string | undefined | null): number => {
  const n = parseFloat(value.replaceAll(",", ""));
  return k ? n * 1000 : n;
};

/** Pay range written in the posting, e.g. "$28 - $35 CAD per hour". Never guesses. */
export function parseStatedPay(text: string | null | undefined): Salary | null {
  if (!text) return null;
  PAY_RANGE.lastIndex = 0;
  for (const m of text.matchAll(PAY_RANGE)) {
    const g = m.groups!;
    const lo = num(m[2], m[3]);
    const hi = num(g.max, g.k2 || m[3]);
    let period: string | undefined;
    if (g.period) {
      period = PERIODS[g.period.toLowerCase()];
    } else {
      // Hint window: the 120 characters before the range (Python's search(text, pos, endpos)).
      const start = m.index!;
      PAY_HINT.lastIndex = Math.max(0, start - 120);
      const found = PAY_HINT.exec(text.slice(0, start));
      if (found) {
        // Hourly and yearly ranges don't overlap, so the size says which; monthly is never inferred.
        period = (["hour", "year"] as const).find((p) => SANE[p][0] <= lo && lo <= hi && hi <= SANE[p][1]);
        if (!period) continue;
      } else continue;
    }
    const bounds = SANE[period];
    if (!(bounds[0] <= lo && lo <= hi && hi <= bounds[1])) continue;
    const end = m.index! + m[0].length;
    const trailing = text.slice(end, end + 8).toUpperCase();
    const isUsd = g.cur1.toUpperCase().includes("US") ||
      ((g.code1 ?? "") + (g.code2 ?? "") + trailing).toUpperCase().includes("USD");
    return { min: pyRound(lo), max: pyRound(hi), currency: isUsd ? "USD" : "CAD", period };
  }
  return null;
}
