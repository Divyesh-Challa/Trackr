import { createClient } from "../supabase/client";

export const listMemories = () => createClient().from("user_memory").select("id, fact, source").order("created_at");
export const addMemory = (fact: string) => createClient().from("user_memory").insert({ fact });
export const updateMemory = (id: string, fact: string) => createClient().from("user_memory").update({ fact }).eq("id", id);
export const deleteMemory = (id: string) => createClient().from("user_memory").delete().eq("id", id);
