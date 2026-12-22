.PHONY: demos db-start db-stop db-reset db-test db-types dev build ingest ingest-test ingest-dry discover

# Local Supabase stack (Postgres, Auth, REST). Requires Docker and the Supabase CLI.
db-start:
	supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor

db-stop:
	supabase stop

# Re-create the local database from supabase/migrations.
db-reset:
	supabase db reset

# pgTAP tests in supabase/tests (RLS isolation, status history).
db-test:
	supabase test db

# Regenerate TypeScript types after changing a migration.
db-types:
	supabase gen types typescript --local > frontend/src/lib/supabase/database.types.ts

dev:
	cd frontend && npm run dev

build:
	cd frontend && npm run build

# Job ingestion: one whole pass of the Edge Function ingest (Deno), written to the local stack.
ingest:
	eval "$$(supabase status -o env | sed 's/^/export /')" && \
	SUPABASE_URL=$$API_URL SUPABASE_SERVICE_ROLE_KEY=$$SERVICE_ROLE_KEY \
	deno run --allow-net --allow-read --allow-env scripts/ingest-local.ts

ingest-dry:
	deno run --allow-net --allow-read --allow-env scripts/ingest-local.ts --dry-run

# Board discovery (Python).
ingest/.venv:
	python3 -m venv ingest/.venv && ingest/.venv/bin/pip install -q -r ingest/requirements.txt

ingest-test: ingest/.venv
	ingest/.venv/bin/python -m pytest ingest/tests -q

# Re-scan seeds.yaml and Canadian YC companies for job boards; review and commit boards.yaml.
discover: ingest/.venv
	ingest/.venv/bin/python -m ingest.discover

# Re-record the six demo videos into frontend/demo-videos/ against the local stack, one at a time.
# Needs `make db-start`, `make ingest` and frontend/.env.local. DEMO_ONLY=04 records only the script whose id starts with 04.
demos:
	cd frontend && npm run demos -- $(if $(DEMO_ONLY),--grep demo-$(DEMO_ONLY))
