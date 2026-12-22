// Fill in descriptions for list postings whose ATS has a public per-job JSON endpoint.
//
// Lists (Simplify and friends) link to Workday and Eightfold career sites without a
// description. Each posting is fetched once: postings already described in the database
// are skipped, and the upsert keeps a stored description when a later run has none.

import { jobType, requirements } from "./classify.ts";
import { type HttpClient, NotFound } from "./http.ts";
import type { JobRecord } from "./models.ts";
import { EIGHTFOLD_DOMAINS, htmlToMarkdown, parseStatedPay, urlsplit } from "./normalize.ts";
import { fromIsoformat, fromTimestamp, isoformat, type PyDateTime, withUtc } from "./pydt.ts";
import { pyre } from "./pyre.ts";

// Bounds the extra time a run spends here; the backlog clears over a few runs.
export const MAX_PER_RUN = 80;
const LOCALE = pyre("^[a-z]{2}-[A-Z]{2}$");

/** The public JSON endpoint for one posting, or null if its site isn't supported. */
export function detailApiUrl(url: string): string | null {
  const parts = urlsplit(url);
  const host = parts.netloc.toLowerCase();
  let segs = parts.path.split("/").filter((s) => s);
  if (host.endsWith(".myworkdayjobs.com")) {
    if (segs.length && LOCALE.test(segs[0])) segs = segs.slice(1);
    if (segs.length >= 3 && segs[1] === "job") {
      const tenant = host.split(".")[0];
      return `https://${host}/wday/cxs/${tenant}/${segs[0]}/${segs.slice(1).join("/")}`;
    }
    return null;
  }
  if (host.endsWith(".myworkdaysite.com")) {
    // https://wd3.myworkdaysite.com/en-US/recruiting/{tenant}/{site}/job/{place}/{title}_{req}
    if (segs.length && LOCALE.test(segs[0])) segs = segs.slice(1);
    if (segs.length >= 5 && segs[0] === "recruiting" && segs[3] === "job") {
      return `https://${host}/wday/cxs/${segs[1]}/${segs[2]}/${segs.slice(3).join("/")}`;
    }
    return null;
  }
  const m = pyre(String.raw`/careers/job/(\d{12})$`).exec(parts.path.replace(/\/+$/, ""));
  if (!m) return null;
  let apiHost: string;
  let domain: string;
  if (host in EIGHTFOLD_DOMAINS) [apiHost, domain] = EIGHTFOLD_DOMAINS[host];
  else if (host.endsWith(".eightfold.ai")) [apiHost, domain] = [host, `${host.split(".")[0]}.com`];
  else return null;
  return `https://${apiHost}/api/apply/v2/jobs/${m[1]}?domain=${domain}`;
}

// deno-lint-ignore no-explicit-any
type Json = any;

/** (description HTML, posted date) from a Workday or Eightfold job response. */
export function parseDetail(data: Json): [string | null, PyDateTime | null] {
  if ("jobPostingInfo" in data) {
    const info = data.jobPostingInfo;
    const start = info.startDate;
    let posted: PyDateTime | null = null;
    if (start) {
      const dt = fromIsoformat(start);
      if (!dt) throw new Error(`Invalid isoformat string: '${start}'`);
      posted = withUtc(dt);
    }
    return [info.jobDescription ?? null, posted];
  }
  const created = data.t_create;
  return [data.job_description ?? null, created ? fromTimestamp(created) : null];
}

/** Fill a record's description and the fields derived from it. True if it changed. */
export function applyDetail(record: JobRecord, html: string | null, posted: PyDateTime | null): boolean {
  const description = htmlToMarkdown(html);
  if (!description) return false;
  record.description_md = description;
  record.job_type = jobType(record.title, description);
  Object.assign(record, requirements(description));
  let pay;
  if (!record.salary_source && (pay = parseStatedPay(description))) {
    Object.assign(record, {
      salary_min: pay.min, salary_max: pay.max, salary_currency: pay.currency,
      salary_period: pay.period, salary_source: "posted",
    });
  }
  if (posted && !record.posted_at) record.posted_at = isoformat(posted);
  return true;
}

export interface EnrichStats {
  filled?: number;
  empty?: number;
  not_found?: number;
  failed?: number;
  deferred?: number;
}

export interface EnrichOptions {
  budgetS?: number;
  /** At most this many fetches. Default MAX_PER_RUN. */
  max?: number;
  /** Fetch only detail URLs this accepts (Workday's only while the Workday lease is held, say). */
  allow?: (api: string) => boolean;
  /** Random source for the shuffle, so tests can pin it. */
  random?: () => number;
  log?: (msg: string) => void;
}

export async function enrich(
  client: HttpClient,
  records: JobRecord[],
  described: Set<string>,
  opts: EnrichOptions = {},
): Promise<EnrichStats> {
  const budgetS = opts.budgetS ?? 180;
  const random = opts.random ?? Math.random;
  let todo: [JobRecord, string][] = [];
  for (const r of records) {
    if (r.description_md || described.has(r.job_url_canonical)) continue;
    const api = detailApiUrl(r.job_url);
    if (api && (!opts.allow || opts.allow(api))) todo.push([r, api]);
  }
  // Shuffled so a posting that keeps getting rate-limited can't block the same queue every hour.
  for (let i = todo.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [todo[i], todo[j]] = [todo[j], todo[i]];
  }
  todo = todo.slice(0, opts.max ?? MAX_PER_RUN);
  if (!todo.length) return { filled: 0 };

  // A rate-limited site retries with backoff; the budget keeps that from stalling the run.
  // Records are filled in place, so whatever finished in time is kept, and a task that
  // finishes after the budget is ignored (the Python version cancels it).
  let expired = false;
  const results: (string | undefined)[] = new Array(todo.length);
  const tasks = todo.map(async ([record, api], i) => {
    let outcome: string;
    try {
      // One try: a 429 backoff holds the host slot for ~35 s; the next hourly run retries anyway.
      const data = await client.getJson(api, { attempts: 1 });
      if (expired) return;
      const [html, posted] = parseDetail(data);
      outcome = applyDetail(record, html, posted) ? "filled" : "empty";
    } catch (err) {
      if (expired) return;
      if (err instanceof NotFound) outcome = "not_found";
      else {
        opts.log?.(`enrich ${api}: ${err}`);
        outcome = "failed"; // one bad posting never fails the run
      }
    }
    results[i] = outcome;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(tasks),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, budgetS * 1000);
    }),
  ]);
  clearTimeout(timer);
  expired = true;
  const done = results.filter((r): r is string => r !== undefined);
  const count = (k: string) => done.filter((r) => r === k).length;
  return {
    filled: count("filled"), empty: count("empty"), not_found: count("not_found"), failed: count("failed"),
    deferred: todo.length - done.length,
  };
}
