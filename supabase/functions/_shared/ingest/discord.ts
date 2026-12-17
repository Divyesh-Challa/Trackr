// New open roles posted to a Discord channel through an incoming webhook. The database hands out each
// role once and at most one batch per 5 minutes across all lanes (ingest_claim_discord); this module
// only formats and sends the batch.

import type { RunStats } from "./store.ts";

/** Roles per message: Discord allows 10 embeds, and a readable list stops well before that. */
export const DISCORD_MAX_ROLES = 10;
/** Used when Discord's 429 carries no usable wait. */
const DEFAULT_RETRY_S = 60;
/** Embed descriptions are cut at 4096 characters by Discord. */
const DESCRIPTION_MAX = 4000;

export interface DiscordRole {
  job_id: string;
  title: string;
  company_name: string;
  city: string | null;
  province: string | null;
  work_model: string | null;
  term: string | null;
}

export interface DiscordStore {
  claimDiscordRoles(max: number): Promise<DiscordRole[]>;
  deferDiscordRoles(jobIds: string[], retryAfterS: number): Promise<void>;
}

export interface PostDiscordOptions {
  /** Webhook URL; default: the DISCORD_WEBHOOK_URL Edge Function secret. */
  webhookUrl?: string | null;
  /** Site origin for the links; default: SITE_URL, else https://trackrjobs.ca. */
  siteUrl?: string;
  fetch?: typeof fetch;
  log?: (msg: string) => void;
}

const SEASON: Record<string, string> = { S: "Summer", F: "Fall", W: "Winter" };

/** "W2027" reads "Winter 2027"; anything else is shown as stored. */
export function termLabel(term: string | null): string | null {
  const m = term?.match(/^([SFW])(\d{4})$/);
  return m ? `${SEASON[m[1]]} ${m[2]}` : term;
}

const cut = (
  s: string,
  n: number,
) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** Neutralizes the characters that would turn a title into markdown, a link or a mention. */
const plain = (s: string) =>
  s.replace(/[\\*_`~|>[\]()@#]/g, (c) => `\\${c}`).replace(/\s+/g, " ").trim();

function placeOf(r: DiscordRole): string {
  if (r.work_model === "remote") return "Remote";
  return r.city ?? r.province ?? "Canada";
}

export function roleUrl(siteUrl: string, jobId: string): string {
  return `${siteUrl.replace(/\/+$/, "")}/discover/${jobId}?utm_source=discord`;
}

/** The webhook body: one embed listing the roles, each linking to its Trackr job page. */
export function discordMessage(roles: DiscordRole[], siteUrl: string) {
  const lines = roles.map((r) => {
    const detail = [
      plain(cut(r.company_name, 60)),
      placeOf(r),
      termLabel(r.term),
    ].filter(Boolean).join(" · ");
    return `• [${plain(cut(r.title, 120))}](${
      roleUrl(siteUrl, r.job_id)
    }) — ${detail}`;
  });
  const n = roles.length;
  return {
    allowed_mentions: { parse: [] },
    embeds: [{
      title: n === 1 ? "1 new role on Trackr" : `${n} new roles on Trackr`,
      description: cut(lines.join("\n"), DESCRIPTION_MAX),
    }],
  };
}

/** Seconds Discord asks us to wait: the Retry-After header, else the JSON body's retry_after. */
async function retryAfterSeconds(res: Response): Promise<number> {
  const header = Number(res.headers.get("retry-after"));
  if (Number.isFinite(header) && header > 0) return Math.ceil(header);
  const body = await res.json().catch(() => null);
  const fromBody = Number(body?.retry_after);
  return Number.isFinite(fromBody) && fromBody > 0
    ? Math.ceil(fromBody)
    : DEFAULT_RETRY_S;
}

/**
 * Claims one batch of new roles and posts it. Does nothing, without claiming, when the webhook secret is
 * unset. A 429 gives the roles back and holds later batches for its retry-after; any other failure is
 * logged and the batch is dropped, never retried, so a broken webhook cannot pile up posts.
 */
export async function postDiscordRoles(
  store: DiscordStore,
  opts: PostDiscordOptions = {},
): Promise<RunStats> {
  const webhook = opts.webhookUrl !== undefined
    ? opts.webhookUrl
    : Deno.env.get("DISCORD_WEBHOOK_URL");
  if (!webhook) return { skipped: "no DISCORD_WEBHOOK_URL" };
  const send = opts.fetch ?? fetch;
  const log = opts.log ?? ((msg: string) => console.warn(msg));
  const siteUrl = opts.siteUrl ?? Deno.env.get("SITE_URL") ??
    "https://trackrjobs.ca";

  const roles = await store.claimDiscordRoles(DISCORD_MAX_ROLES);
  if (!roles.length) return { posted: 0 };
  try {
    const res = await send(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(discordMessage(roles, siteUrl)),
    });
    if (res.status === 429) {
      const wait = await retryAfterSeconds(res);
      await store.deferDiscordRoles(roles.map((r) => r.job_id), wait);
      return { posted: 0, deferred: roles.length, retry_after_s: wait };
    }
    await res.body?.cancel();
    if (!res.ok) {
      log(`discord post failed: ${res.status}`);
      return { posted: 0, failed: roles.length };
    }
    return { posted: roles.length };
  } catch (err) {
    // Not the message: Deno puts the request URL, which holds the webhook token, in it.
    log(`discord post failed: ${err instanceof Error ? err.name : "error"}`);
    return { posted: 0, failed: roles.length };
  }
}
