/** The Discord invite from the site's DISCORD_INVITE_URL environment variable; null when unset or not an https link. */
export function discordInviteUrl(value: string | undefined = process.env.DISCORD_INVITE_URL): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
