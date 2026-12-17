// Writes the week's social posts from live public feed data and saves them to Buffer as drafts.
// Nothing publishes: every post is created with saveToDraft true, so the founder schedules or deletes it in Buffer.
// Run from frontend/ every Monday morning:
//   NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=... SITE_URL=https://your-domain \
//   ANTHROPIC_API_KEY=... BUFFER_API_KEY=... \
//     node --experimental-strip-types scripts/weekly-buffer-drafts.mts [--save] [--no-ai] [--only linkedin,instagram]
// Without --save it prints the drafts and sends nothing to Buffer. Without ANTHROPIC_API_KEY (or with --no-ai)
// it uses the fixed template. Reddit is never drafted: it stays manual.
import { createClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import {
  CREATE_DRAFT_MUTATION, SERVICES, buildFacts, draftInput, draftPrompt, factLines, guardDraft, templateDraft, weeklyLink,
  type BufferChannel, type DraftJob, type Service,
} from "../src/lib/weekly-drafts.ts";
import { SITE_URL } from "../src/lib/site.ts";

const args = process.argv.slice(2);
const save = args.includes("--save");
const useAi = !args.includes("--no-ai") && !!process.env.ANTHROPIC_API_KEY;
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0 ? new Set(args[onlyIdx + 1]?.split(",")) : null;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error("usage: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (and BUFFER_API_KEY with --save)");
  process.exit(1);
}
const bufferKey = process.env.BUFFER_API_KEY;
if (save && !bufferKey) {
  console.error("--save needs BUFFER_API_KEY");
  process.exit(1);
}

async function loadJobs(): Promise<DraftJob[]> {
  const db = createClient(url!, key!, { auth: { persistSession: false } });
  const jobs: DraftJob[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("job_feed")
      .select("company_name, city, disciplines, job_type, posted_sort, is_repost, salary_min")
      .eq("is_active", true)
      .eq("hidden", false)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`Failed to load jobs: ${error.message}`);
    jobs.push(...(data as DraftJob[]));
    if (data.length < 1000) return jobs;
  }
}

// The key goes only in the Authorization header; errors print Buffer's message, never the request.
async function buffer<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const res = await fetch(process.env.BUFFER_API_URL ?? "https://api.buffer.com", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${bufferKey}` },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await res.json().catch(() => null)) as { data?: T; errors?: { message: string }[] } | null;
  if (!res.ok || !body || body.errors?.length) throw new Error(`Buffer ${res.status}: ${body?.errors?.map((e) => e.message).join("; ") ?? "no response body"}`);
  return body.data as T;
}

async function loadChannels(): Promise<BufferChannel[]> {
  const orgs = await buffer<{ account: { organizations: { id: string }[] } }>("query { account { organizations { id } } }");
  const out: BufferChannel[] = [];
  for (const org of orgs.account.organizations) {
    const data = await buffer<{ channels: BufferChannel[] }>(
      "query Channels($org: OrganizationId!) { channels(input: { organizationId: $org }) { id name service } }",
      { org: org.id }
    );
    out.push(...data.channels);
  }
  return out;
}

async function write(service: Service, facts: ReturnType<typeof buildFacts>, link: string): Promise<string> {
  if (useAi) {
    const client = new Anthropic();
    for (let attempt = 0; attempt < 2; attempt++) {
      const msg = await client.messages.create({
        model: "claude-sonnet-5-5",
        max_tokens: 1024,
        messages: [{ role: "user", content: draftPrompt(service, facts, link) }],
      });
      const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
      const verdict = guardDraft(text, service, facts, link);
      if (verdict.ok) return text;
      console.warn(`${service}: model draft rejected (${verdict.reason}), attempt ${attempt + 1}`);
    }
  }
  return templateDraft(service, facts, link);
}

const now = new Date();
const facts = buildFacts(await loadJobs(), now);
console.log(factLines(facts).map((l) => `fact: ${l}`).join("\n"));

const channels = save ? (await loadChannels()).filter((c) => (SERVICES as string[]).includes(c.service)) : [];
const services = save ? [...new Set(channels.map((c) => c.service as Service))] : SERVICES;
if (save && !services.length) console.warn("No LinkedIn, Instagram, TikTok or YouTube channel is connected in Buffer.");

let failed = 0;
for (const service of services.filter((s) => !only || only.has(s))) {
  const text = await write(service, facts, weeklyLink(SITE_URL, service, now));
  console.log(`\n--- ${service} ---\n${text}`);
  if (!save) continue;
  for (const channel of channels.filter((c) => c.service === service)) {
    try {
      const res = await buffer<{ createPost: { post?: { id: string }; message?: string } }>(CREATE_DRAFT_MUTATION, {
        input: draftInput(channel.id, text),
      });
      if (res.createPost.post) console.log(`saved draft ${res.createPost.post.id} to ${channel.name} (${service})`);
      else throw new Error(res.createPost.message ?? "no post returned");
    } catch (e) {
      failed++;
      console.error(`${channel.name} (${service}): ${(e as Error).message}`);
    }
  }
}
if (failed) process.exit(1);
