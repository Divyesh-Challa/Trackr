import { createClient } from "../supabase/client";

export const getDigestOptIn = () => createClient().from("profiles").select("digest_opt_in").maybeSingle();

export async function setDigestOptIn(next: boolean) {
  const { data: { user } } = await createClient().auth.getUser();
  return createClient().from("profiles").update({ digest_opt_in: next }).eq("id", user?.id ?? "");
}
