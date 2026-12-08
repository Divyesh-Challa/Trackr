import { createClient } from "../supabase/client";

export const getLeaderboardSettings = () => createClient().from("profiles").select("handle, leaderboard_opt_in").maybeSingle();

export async function saveLeaderboardSettings(handle: string | null, optIn: boolean) {
  const sb = createClient();
  const { data: { user } } = await sb.auth.getUser();
  return sb.from("profiles").update({ handle, leaderboard_opt_in: optIn }).eq("id", user?.id ?? "");
}
