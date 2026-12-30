import { getCloudflareContext } from "@opennextjs/cloudflare";

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
};

type SendEmail = { send(message: OutgoingEmail & { from: string }): Promise<{ messageId: string }> };

/** The `send_email` binding named EMAIL in wrangler.jsonc. Absent under `next dev` and in tests. */
function binding(): SendEmail | null {
  try {
    const { env } = getCloudflareContext();
    return (env as { EMAIL?: SendEmail }).EMAIL ?? null;
  } catch {
    return null;
  }
}

/** EMAIL_FROM is a sender address on a domain onboarded to Cloudflare Email Sending, as `Name <a@b.c>` or `a@b.c`. */
export function emailConfigured(): boolean {
  return Boolean(process.env.EMAIL_FROM && binding());
}

/** Throws when the sender is not configured or Cloudflare refuses the message, so callers can retry (Stripe) or page (monitor). */
export async function sendEmail(message: OutgoingEmail): Promise<{ messageId: string }> {
  const from = process.env.EMAIL_FROM;
  const email = binding();
  if (!from || !email) throw new Error("email not configured");
  const result = await email.send({ from, ...message });
  return { messageId: result.messageId };
}
