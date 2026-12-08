import { createClient } from "../supabase/client";

export const insertFeedback = (row: { kind: string; message: string; wants_reply: boolean }) => createClient().from("feedback").insert(row);
