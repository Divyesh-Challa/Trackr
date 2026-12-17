// Renders the weekly social cards (plain PNGs from public feed data) into a folder.
// Run it once a week (Monday morning fits), from frontend/, against production's public URL and publishable key:
//   NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=... SITE_URL=https://your-domain \
//     node --experimental-strip-types scripts/render-social-cards.mts ~/cards/$(date +%F) [--source instagram]
// Five cards (overall, by city, by discipline, companies hiring, last 24 hours), each at 1080x1350 and 1080x1920.
// Each prints a link tagged utm_source (default "cards"; use one value per platform), utm_medium=social and
// utm_campaign=<date>-<card>, so signup_sources shows which cards bring sign-ups.
// Reads only public job data. Needs network for fonts and company logos; a company without a usable logo shows initials.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { ImageResponse } from "next/og.js";
import { buildCards, cardLink, displayLink, type Card, type CardJob } from "../src/lib/social-cards.ts";
import { SITE_URL } from "../src/lib/site.ts";

const args = process.argv.slice(2);
const flag = args.indexOf("--source");
const source = flag >= 0 ? args.splice(flag, 2)[1] : "cards";
const outDir = args[0];
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!outDir || !url || !key) {
  console.error("usage: NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=... node --experimental-strip-types scripts/render-social-cards.mts <out-dir> [--source <utm_source>]");
  process.exit(1);
}

const SIZES = [{ name: "1080x1350", width: 1080, height: 1350 }, { name: "1080x1920", width: 1080, height: 1920 }];
const now = new Date();

async function loadJobs(): Promise<CardJob[]> {
  const db = createClient(url!, key!, { auth: { persistSession: false } });
  // Eight days covers the seven-day window whatever time of day the cards are made.
  const since = new Date(now.getTime() - 8 * 86_400_000).toISOString();
  const jobs: CardJob[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("job_feed")
      .select("company_name, company_domain, city, disciplines, job_type, title, posted_sort, is_repost")
      .eq("is_active", true)
      .in("job_type", ["coop", "internship"])
      .gte("posted_sort", since)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`Failed to load jobs: ${error.message}`);
    jobs.push(...(data as CardJob[]));
    if (data.length < 1000) return jobs;
  }
}

// Trackr's type (Geist, Bricolage Grotesque, Zilla Slab) from Google Fonts; the bundled Noto Sans is the fallback.
async function loadFont(family: string, weight: number): Promise<ArrayBuffer | null> {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}`, { headers: { "User-Agent": "Mozilla/5.0" } })).text();
    const src = css.match(/src: url\((https:[^)]+)\) format\('(?:truetype|opentype)'\)/)?.[1];
    return src ? await (await fetch(src)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

/** Favicon as a data URI; unknown domains come back as a 16px globe, which counts as no logo. */
async function loadLogo(domain: string): Promise<string | null> {
  try {
    const res = await fetch(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!res.ok || bytes.length < 24 || bytes.readUInt32BE(16) <= 16) return null;
    return `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

type El = { type: string; props: Record<string, unknown> };
const h = (type: string, style: Record<string, unknown>, children?: unknown, extra: Record<string, unknown> = {}): El => ({
  type,
  props: { ...extra, style: { display: "flex", ...style }, children },
});
const INK = "#0f0f0e", MUTED = "#55534e", ACCENT = "rgb(36 86 214)", RULE = "#d9d6cf";

function cardElement(card: Card, link: string, logos: Map<string, string | null>, width: number, height: number): El {
  const rows = card.rows.map((r) => {
    const logo = r.domain ? logos.get(r.domain) : null;
    const initials = r.label.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
    const mark = card.id === "companies" || card.id === "24h"
      ? logo
        ? h("img", { width: 72, height: 72, objectFit: "contain" }, undefined, { src: logo, width: 72, height: 72 })
        : h("div", { width: 72, height: 72, background: "#ecebe6", color: MUTED, fontSize: 28, alignItems: "center", justifyContent: "center" }, initials)
      : null;
    return h("div", { alignItems: "center", gap: 24, paddingTop: 20, paddingBottom: 20, borderTop: `2px solid ${RULE}` }, [
      mark,
      h("div", { flex: 1, fontSize: card.id === "24h" ? 34 : 44, lineHeight: 1.2 }, r.label),
      h("div", { fontSize: card.id === "24h" ? 28 : 44, color: card.id === "24h" ? MUTED : ACCENT, fontWeight: 700 }, r.value),
    ].filter(Boolean));
  });
  return h("div", { width, height, flexDirection: "column", justifyContent: "space-between", padding: 80, background: "#ffffff", color: INK, fontFamily: "Geist, sans-serif" }, [
    h("div", { flexDirection: "column", gap: 28 }, [
      h("div", { justifyContent: "space-between", alignItems: "baseline" }, [
        h("div", { fontSize: 52, fontFamily: "Zilla Slab, serif", color: ACCENT }, "Trackr"),
        h("div", { fontSize: 32, color: MUTED }, card.eyebrow),
      ]),
      card.big && h("div", { fontSize: 240, lineHeight: 1, fontFamily: "Bricolage Grotesque, sans-serif", fontWeight: 700, letterSpacing: -6 }, card.big),
      h("div", { fontSize: card.big ? 56 : 68, lineHeight: 1.1, fontFamily: "Bricolage Grotesque, sans-serif", fontWeight: 700 }, card.headline),
    ].filter(Boolean)),
    h("div", { flexDirection: "column" }, rows),
    h("div", { flexDirection: "column", gap: 12 }, [
      h("div", { fontSize: 28, color: MUTED }, "Canadian tech internships, co-ops and new grad roles"),
      h("div", { fontSize: 28, color: ACCENT, wordBreak: "break-all" }, displayLink(link)),
    ]),
  ]);
}

const [jobs, geist, geistBold, bricolage, zilla] = await Promise.all([
  loadJobs(), loadFont("Geist", 400), loadFont("Geist", 700), loadFont("Bricolage+Grotesque", 700), loadFont("Zilla+Slab", 600),
]);
const fonts = [
  geist && { name: "Geist", data: geist, weight: 400 as const },
  geistBold && { name: "Geist", data: geistBold, weight: 700 as const },
  bricolage && { name: "Bricolage Grotesque", data: bricolage, weight: 700 as const },
  zilla && { name: "Zilla Slab", data: zilla, weight: 600 as const },
].filter((f): f is NonNullable<typeof f> => !!f);
if (fonts.length < 4) console.warn("Some Trackr fonts could not be downloaded; those cards use the fallback font.");

const cards = buildCards(jobs, now);
const domains = [...new Set(cards.flatMap((c) => c.rows.flatMap((r) => (r.domain ? [r.domain] : []))))];
const logos = new Map(await Promise.all(domains.map(async (d) => [d, await loadLogo(d)] as const)));

mkdirSync(outDir, { recursive: true });
for (const card of cards) {
  const link = cardLink(SITE_URL, card, now, source);
  for (const size of SIZES) {
    const res = new ImageResponse(cardElement(card, link, logos, size.width, size.height) as never, { width: size.width, height: size.height, ...(fonts.length ? { fonts } : {}) });
    const file = join(outDir, `${card.id}-${size.name}.png`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    console.log(file);
  }
}
console.log(`${jobs.length} roles read; link base ${SITE_URL}`);
