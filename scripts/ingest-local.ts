// Fill a local database from live sources: one whole ingest pass of the Edge Function code, written
// through the stack's API with its service-role key. Production runs the same pass in one-minute steps
// (ingest-full), which only matters under a hosted worker's CPU limit.
//
//   make ingest       # the local stack from `make db-start`
//   make ingest-dry   # fetch and normalize, write nothing, print the run's stats
//
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY unless --dry-run. Push alerts go out only when
// VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are set, as in the Edge lanes.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { PoliteClient, runIngest, sendAlerts, SupabaseStore } from "../supabase/functions/_shared/ingest/mod.ts";

const dryRun = Deno.args.includes("--dry-run");
const read = (path: string) => Deno.readTextFile(new URL(path, import.meta.url));
const config = { boardsYaml: await read("../ingest/boards.yaml"), seedsYaml: await read("../ingest/seeds.yaml") };

let store: SupabaseStore | undefined;
if (!dryRun) {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (make ingest reads them from `supabase status`).");
    Deno.exit(1);
  }
  store = new SupabaseStore(createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }));
}

const res = await runIngest({
  client: new PoliteClient(),
  config,
  store,
  dryRun,
  alerts: (s) => sendAlerts(s),
});
if (dryRun) console.log(JSON.stringify(res.stats, null, 2));
else console.log(`run ${res.status}: +${res.inserted} new, ${res.updated} updated, ${res.deactivated} deactivated`);
