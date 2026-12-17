import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import {
  discordMessage,
  type DiscordRole,
  type DiscordStore,
  postDiscordRoles,
  roleUrl,
  termLabel,
} from "./discord.ts";

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const role = (n: number, over: Partial<DiscordRole> = {}): DiscordRole => ({
  job_id: ID(n),
  title: `Software Engineer Intern ${n}`,
  company_name: "Shopify",
  city: "Ottawa",
  province: "ON",
  work_model: "hybrid",
  term: "W2027",
  ...over,
});

function fakeStore(roles: DiscordRole[]) {
  const calls = {
    claimed: [] as number[],
    deferred: [] as { ids: string[]; s: number }[],
  };
  const store: DiscordStore = {
    claimDiscordRoles(max) {
      calls.claimed.push(max);
      return Promise.resolve(roles.slice(0, max));
    },
    deferDiscordRoles(ids, s) {
      calls.deferred.push({ ids, s });
      return Promise.resolve();
    },
  };
  return { store, calls };
}

function stubFetch(respond: () => Response | Promise<Response>) {
  const sent: { url: string; body: ReturnType<typeof discordMessage> }[] = [];
  const f: typeof fetch = async (input, init) => {
    sent.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return await respond();
  };
  return { f, sent };
}

const SITE = "https://trackrjobs.ca";
const opts = (f: typeof fetch) => ({
  webhookUrl: "https://discord.com/api/webhooks/1/token",
  siteUrl: SITE,
  fetch: f,
  log: () => {},
});

Deno.test("a batch lists title, company, city and term, each linking to its job page with utm_source=discord", () => {
  const msg = discordMessage([
    role(1),
    role(2, { city: null, province: "BC", term: "S2027" }),
  ], SITE);
  const desc = msg.embeds[0].description;
  assertEquals(msg.embeds[0].title, "2 new roles on Trackr");
  assertEquals(
    desc.split("\n"),
    [
      `• [Software Engineer Intern 1](${SITE}/discover/${
        ID(1)
      }?utm_source=discord) — Shopify · Ottawa · Winter 2027`,
      `• [Software Engineer Intern 2](${SITE}/discover/${
        ID(2)
      }?utm_source=discord) — Shopify · BC · Summer 2027`,
    ],
  );
  assertEquals(msg.allowed_mentions, { parse: [] });
});

Deno.test("remote roles say Remote, and a role with no term omits it", () => {
  const desc =
    discordMessage([role(1, { work_model: "remote", term: null })], SITE)
      .embeds[0].description;
  assertStringIncludes(desc, "— Shopify · Remote");
  assert(!desc.endsWith("·"));
});

Deno.test("titles cannot inject links or mentions", () => {
  const desc = discordMessage([
    role(1, { title: "Intern [click](https://evil.example) @everyone" }),
  ], SITE).embeds[0].description;
  assertStringIncludes(
    desc,
    "Intern \\[click\\]\\(https://evil.example\\) \\@everyone",
  );
});

Deno.test("terms read as seasons; links drop a trailing slash on the site", () => {
  assertEquals(termLabel("F2026"), "Fall 2026");
  assertEquals(termLabel("Summer"), "Summer");
  assertEquals(
    roleUrl("https://trackrjobs.ca/", ID(1)),
    `https://trackrjobs.ca/discover/${ID(1)}?utm_source=discord`,
  );
});

Deno.test("an unset webhook skips quietly: nothing claimed, nothing sent", async () => {
  const { store, calls } = fakeStore([role(1)]);
  const { f, sent } = stubFetch(() => new Response(null, { status: 204 }));
  const stats = await postDiscordRoles(store, { ...opts(f), webhookUrl: null });
  assertEquals(stats, { skipped: "no DISCORD_WEBHOOK_URL" });
  assertEquals(calls.claimed, []);
  assertEquals(sent.length, 0);
});

Deno.test("with no override and the secret unset, nothing is claimed", async () => {
  Deno.env.delete("DISCORD_WEBHOOK_URL");
  const { store, calls } = fakeStore([role(1)]);
  assertEquals(await postDiscordRoles(store), {
    skipped: "no DISCORD_WEBHOOK_URL",
  });
  assertEquals(calls.claimed, []);
});

Deno.test("the DISCORD_WEBHOOK_URL secret is read when no override is given", async () => {
  const { store } = fakeStore([role(1)]);
  const { f, sent } = stubFetch(() => new Response(null, { status: 204 }));
  Deno.env.set(
    "DISCORD_WEBHOOK_URL",
    "https://discord.com/api/webhooks/9/secret",
  );
  try {
    const stats = await postDiscordRoles(store, { siteUrl: SITE, fetch: f });
    assertEquals(stats, { posted: 1 });
    assertEquals(sent[0].url, "https://discord.com/api/webhooks/9/secret");
  } finally {
    Deno.env.delete("DISCORD_WEBHOOK_URL");
  }
});

Deno.test("twelve new roles go out as one message of ten; the claim asks for at most ten", async () => {
  const { store, calls } = fakeStore(
    Array.from({ length: 12 }, (_, i) => role(i + 1)),
  );
  const { f, sent } = stubFetch(() => new Response(null, { status: 204 }));
  assertEquals(await postDiscordRoles(store, opts(f)), { posted: 10 });
  assertEquals(calls.claimed, [10]);
  assertEquals(sent.length, 1);
  assertEquals(sent[0].body.embeds[0].description.split("\n").length, 10);
});

Deno.test("nothing new sends nothing", async () => {
  const { store } = fakeStore([]);
  const { f, sent } = stubFetch(() => new Response(null, { status: 204 }));
  assertEquals(await postDiscordRoles(store, opts(f)), { posted: 0 });
  assertEquals(sent.length, 0);
});

Deno.test("HTTP 429 defers the batch by the retry-after header and sends once", async () => {
  const { store, calls } = fakeStore([role(1), role(2)]);
  const { f, sent } = stubFetch(() =>
    new Response(JSON.stringify({ retry_after: 1.5 }), {
      status: 429,
      headers: { "retry-after": "42" },
    })
  );
  const stats = await postDiscordRoles(store, opts(f));
  assertEquals(stats, { posted: 0, deferred: 2, retry_after_s: 42 });
  assertEquals(calls.deferred, [{ ids: [ID(1), ID(2)], s: 42 }]);
  assertEquals(sent.length, 1);
});

Deno.test("HTTP 429 without the header uses the body's retry_after, rounded up", async () => {
  const { store, calls } = fakeStore([role(1)]);
  const { f } = stubFetch(() =>
    new Response(
      JSON.stringify({ message: "rate limited", retry_after: 1.5 }),
      { status: 429 },
    )
  );
  await postDiscordRoles(store, opts(f));
  assertEquals(calls.deferred[0].s, 2);
});

Deno.test("any other failure is logged without the webhook token, never retried and never deferred", async () => {
  const { store, calls } = fakeStore([role(1)]);
  const logs: string[] = [];
  const { f, sent } = stubFetch(() => new Response("nope", { status: 500 }));
  assertEquals(
    await postDiscordRoles(store, { ...opts(f), log: (m) => logs.push(m) }),
    { posted: 0, failed: 1 },
  );
  assertEquals(sent.length, 1);
  assertEquals(calls.deferred, []);
  assertEquals(logs, ["discord post failed: 500"]);

  const throwing: typeof fetch = () =>
    Promise.reject(
      new TypeError(
        "error sending request for url (https://discord.com/api/webhooks/1/token)",
      ),
    );
  logs.length = 0;
  assertEquals(
    await postDiscordRoles(store, {
      ...opts(throwing),
      log: (m) => logs.push(m),
    }),
    { posted: 0, failed: 1 },
  );
  assertEquals(logs, ["discord post failed: TypeError"]);
});
