export const USER_AGENT = "TrackrJobsBot/1.0 (+https://github.com/Divyesh-Challa/trackr; public job postings only)";

// Hosts that rate-limit aggressively: [max concurrent requests, seconds between requests].
export const HOST_PACING: Map<string, [number, number]> = new Map([
  ["apply.workable.com", [1, 1.5]],
  ["api.smartrecruiters.com", [2, 0.3]],
  ["qualcomm.eightfold.ai", [1, 1.0]], // 429s quickly
  ["myworkdayjobs.com", [1, 2.0]], // one limit across every tenant
]);

export function paceKey(host: string): string {
  return host.endsWith(".myworkdayjobs.com") ? "myworkdayjobs.com" : host;
}

export class NotFound extends Error {
  constructor(url: string) {
    super(url);
    this.name = "NotFound";
  }
}

export class HttpStatusError extends Error {
  constructor(public status: number, public url: string) {
    super(`HTTP ${status} for ${url}`);
    this.name = "HttpStatusError";
  }
}

export interface GetOptions {
  params?: Record<string, string | number>;
  attempts?: number;
}

/** What the sources and enrichment need from an HTTP client; tests and the parity harness supply fakes. */
export interface HttpClient {
  // deno-lint-ignore no-explicit-any
  getJson(url: string, opts?: GetOptions): Promise<any>;
  getText(url: string, opts?: GetOptions): Promise<string>;
  resolve(url: string): Promise<string>;
}

class Semaphore {
  private waiting: (() => void)[] = [];
  private free: number;
  constructor(size: number) {
    this.free = size;
  }
  async acquire(): Promise<void> {
    if (this.free > 0) {
      this.free--;
      return;
    }
    await new Promise<void>((resolve) => this.waiting.push(resolve));
  }
  release(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.free++;
  }
}

export interface PoliteClientOptions {
  perHost?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  sleep?: (seconds: number) => Promise<void>;
}

const defaultSleep = (seconds: number) => new Promise<void>((r) => setTimeout(r, seconds * 1000));

/** fetch with a per-host concurrency cap, per-host spacing, and retry on 429/5xx. */
export class PoliteClient implements HttpClient {
  private limits = new Map<string, Semaphore>();
  private perHost: number;
  private timeoutMs: number;
  private fetchFn: typeof fetch;
  private sleep: (seconds: number) => Promise<void>;
  private headers = { "User-Agent": USER_AGENT, "Accept": "application/json, text/plain, */*" };

  constructor(opts: PoliteClientOptions = {}) {
    this.perHost = opts.perHost ?? 4;
    this.timeoutMs = opts.timeoutMs ?? 25_000;
    this.fetchFn = opts.fetch ?? ((...a) => fetch(...a));
    this.sleep = opts.sleep ?? defaultSleep;
  }

  private limit(host: string): Semaphore {
    let s = this.limits.get(host);
    if (!s) {
      s = new Semaphore(HOST_PACING.get(host)?.[0] ?? this.perHost);
      this.limits.set(host, s);
    }
    return s;
  }

  private request(url: string, method: string, params?: GetOptions["params"]): Promise<Response> {
    let target = url;
    if (params && Object.keys(params).length) {
      const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
      target += (url.includes("?") ? "&" : "?") + q;
    }
    return this.fetchFn(target, {
      method,
      headers: this.headers,
      redirect: "follow",
      signal: AbortSignal.timeout(this.timeoutMs),
    });
  }

  async get(url: string, opts: GetOptions = {}): Promise<Response> {
    const attempts = opts.attempts ?? 4;
    const host = paceKey(new URL(url).host);
    const spacing = HOST_PACING.get(host)?.[1] ?? 0;
    const sem = this.limit(host);
    await sem.acquire();
    try {
      for (let attempt = 0; attempt < attempts; attempt++) {
        let resp: Response;
        try {
          resp = await this.request(url, "GET", opts.params);
        } catch (err) {
          if (attempt === attempts - 1) throw err;
          await this.sleep(2 ** attempt);
          continue;
        }
        if (resp.status === 404 || resp.status === 410) {
          await resp.body?.cancel();
          throw new NotFound(url);
        }
        if (resp.status === 429 || resp.status >= 500) {
          await resp.body?.cancel();
          if (attempt === attempts - 1) {
            if (spacing) await this.sleep(spacing); // keep the host's pacing even when giving up
            throw new HttpStatusError(resp.status, url);
          }
          const retryAfter = resp.headers.get("retry-after") ?? "";
          await this.sleep(/^\d+$/.test(retryAfter) ? Math.min(Number(retryAfter), 60) : 5 * 2 ** attempt);
          continue;
        }
        if (!resp.ok) {
          await resp.body?.cancel();
          throw new HttpStatusError(resp.status, url);
        }
        if (spacing) await this.sleep(spacing);
        return resp;
      }
      throw new Error("unreachable");
    } finally {
      sem.release();
    }
  }

  /** Final URL after redirects (for link shorteners). Returns the input on failure. */
  async resolve(url: string): Promise<string> {
    const sem = this.limit(paceKey(new URL(url).host));
    await sem.acquire();
    try {
      let resp = await this.request(url, "HEAD");
      if (resp.status >= 400) {
        await resp.body?.cancel();
        resp = await this.request(url, "GET");
      }
      await resp.body?.cancel();
      return resp.url || url;
    } catch {
      return url;
    } finally {
      sem.release();
    }
  }

  // deno-lint-ignore no-explicit-any
  async getJson(url: string, opts?: GetOptions): Promise<any> {
    return (await this.get(url, opts)).json();
  }

  async getText(url: string, opts?: GetOptions): Promise<string> {
    return (await this.get(url, opts)).text();
  }
}

