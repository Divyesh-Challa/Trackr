import { createClient } from "../supabase/client";

export async function fetchJobDescription(id: string) {
  const { data, error } = await createClient().from("jobs").select("description_md").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data.description_md;
}
