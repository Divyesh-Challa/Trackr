import { GUIDES } from "@/lib/blog";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function GET() {
  const items = GUIDES.map(
    (g) => `<item><title>${esc(g.title)}</title><link>${SITE_URL}/blog/${g.slug}</link><guid>${SITE_URL}/blog/${g.slug}</guid><pubDate>${new Date(`${g.date}T12:00:00Z`).toUTCString()}</pubDate><description>${esc(g.description)}</description></item>`
  ).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Trackr blog</title><link>${SITE_URL}/blog</link><description>Guides for Canadian tech internships, co-ops and new grad roles.</description>${items}</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
