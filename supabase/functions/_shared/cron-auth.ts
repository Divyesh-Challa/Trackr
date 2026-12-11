// pg_cron calls the ingest functions with `Authorization: Bearer <INGEST_CRON_SECRET>` (the vault's
// `ingest_cron_secret`). JWT checks are off for these functions (config.toml) so the cron needs no user token.

async function sha(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function cronAuthorized(req: Request): Promise<boolean> {
  const secret = Deno.env.get("INGEST_CRON_SECRET");
  if (!secret) return false;
  // Compare digests, so the comparison takes the same time whatever the input.
  return (await sha(req.headers.get("Authorization") ?? "")) === (await sha(`Bearer ${secret}`));
}
