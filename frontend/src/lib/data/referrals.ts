import { createClient } from "../supabase/client";

export const myReferral = () => createClient().rpc("my_referral");
