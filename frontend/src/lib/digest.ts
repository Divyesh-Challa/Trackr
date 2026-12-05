import { createHmac, timingSafeEqual } from "node:crypto";

export type DigestJob = { id: string; title: string; company: string; place: string };

/** Signs the user id so the unsubscribe link works without signing in and can't be forged. */
export function unsubscribeToken(userId: string, secret: string) {
  return createHmac("sha256", secret).update(`digest-unsubscribe:${userId}`).digest("base64url");
}

export function validUnsubscribe(userId: string, token: string, secret: string) {
  const want = Buffer.from(unsubscribeToken(userId, secret));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderDigest({ name, jobs, site, unsubscribeUrl }: {
  name: string; jobs: DigestJob[]; site: string; unsubscribeUrl: string;
}) {
  const first = name.trim().split(/\s+/)[0];
  const link = (id: string) => `${site}/discover/${id}?utm_source=digest&utm_medium=email`;
  const subject = jobs.length === 1
    ? `New on Trackr: ${jobs[0].title} at ${jobs[0].company}`
    : `${jobs.length} new roles for you, including ${jobs[0].company}`;
  const greeting = first ? `Hi ${first},` : "Hi,";
  const text = [
    greeting, "", "New postings that match your targets since your last digest:", "",
    ...jobs.map((j) => `- ${j.title} at ${j.company} (${j.place})\n  ${link(j.id)}`), "",
    `See everything new: ${site}/discover?sort=recent&utm_source=digest&utm_medium=email`, "",
    `Stop these emails: ${unsubscribeUrl}`,
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f6f4;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1c1b19">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:28px">
<p style="margin:0 0 8px">${esc(greeting)}</p>
<p style="margin:0 0 20px;color:#55534e">New postings that match your targets since your last digest:</p>
${jobs.map((j) => `<a href="${esc(link(j.id))}" style="display:block;padding:14px 0;border-top:1px solid #ecebe8;text-decoration:none;color:#1c1b19">
<strong style="display:block;font-size:16px">${esc(j.title)}</strong>
<span style="color:#55534e;font-size:14px">${esc(j.company)} · ${esc(j.place)}</span></a>`).join("\n")}
<p style="margin:24px 0 0"><a href="${esc(`${site}/discover?sort=recent&utm_source=digest&utm_medium=email`)}" style="color:#2f5bea">See everything new on Trackr</a></p>
</div>
<p style="max-width:560px;margin:16px auto 0;font-size:12px;color:#8a8780">You get this because the daily digest is on in your Trackr profile. <a href="${esc(unsubscribeUrl)}" style="color:#8a8780">Unsubscribe</a></p>
</body></html>`;
  return { subject, html, text };
}
