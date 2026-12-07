import hiringCalendar from "@/content/guides/hiring-calendar";
import resumeBullets from "@/content/guides/resume-bullets";
import starAnswers from "@/content/guides/star-answers";
import followUp from "@/content/guides/follow-up";
import firstCoop from "@/content/guides/first-co-op";

export type Guide = { slug: string; title: string; description: string; date: string; body: string };

/** Newest first; this order also drives older/newer links. */
export const GUIDES: Guide[] = [hiringCalendar, resumeBullets, starAnswers, followUp, firstCoop];

export const getGuide = (slug: string) => GUIDES.find((g) => g.slug === slug) ?? null;

export const readingMinutes = (body: string) => Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 220));

export const headingId = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** The `## ` headings, which the article renders with these ids. */
export const toc = (body: string) =>
  body.split("\n").filter((l) => l.startsWith("## ")).map((l) => ({ id: headingId(l.slice(3).trim()), text: l.slice(3).trim() }));

export const neighbours = (slug: string) => {
  const i = GUIDES.findIndex((g) => g.slug === slug);
  return { newer: GUIDES[i - 1] ?? null, older: GUIDES[i + 1] ?? null };
};
