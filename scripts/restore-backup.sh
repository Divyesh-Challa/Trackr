#!/usr/bin/env bash
# Decrypts a GPG-encrypted pg_dump archive (.dump.gpg) into an ephemeral Postgres 17
# container and verifies that the public, auth, and legacy schemas restore with expected tables.
#
# Usage:
#   BACKUP_PASSPHRASE="..." ./scripts/restore-backup.sh path/to/trackr-YYYY-MM-DD.dump.gpg
set -euo pipefail

backup_file="${1:-${BACKUP_FILE:-}}"
if [ -z "$backup_file" ]; then
  echo "Usage: BACKUP_PASSPHRASE=... $0 <backup-file.dump.gpg>" >&2
  exit 1
fi

if [ ! -f "$backup_file" ]; then
  echo "Error: backup file not found: $backup_file" >&2
  exit 1
fi

if [ -z "${BACKUP_PASSPHRASE:-}" ]; then
  echo "Error: BACKUP_PASSPHRASE is required." >&2
  exit 1
fi

for cmd in gpg docker; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: required command not found: $cmd" >&2
    exit 1
  fi
done

tmp_dir="$(mktemp -d)"
container_name="trackr-restore-test-$$"

cleanup() {
  docker rm -f "$container_name" >/dev/null 2>&1 || true
  rm -rf "$tmp_dir"
}
trap cleanup EXIT

dump_file="${tmp_dir}/trackr.dump"
echo "Decrypting ${backup_file}..."
gpg --batch --yes --pinentry-mode loopback \
  --passphrase-file <(printf '%s' "$BACKUP_PASSPHRASE") \
  --decrypt -o "$dump_file" "$backup_file"

if [ ! -s "$dump_file" ]; then
  echo "Error: decrypted dump file is empty." >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Error: Docker daemon is not running." >&2
  exit 1
fi

echo "Starting ephemeral postgres:17 container (${container_name})..."
docker run -d \
  --name "$container_name" \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=postgres \
  -v "${tmp_dir}:/backup:ro" \
  postgres:17 >/dev/null

ready=0
for _ in $(seq 1 30); do
  if docker exec "$container_name" pg_isready -U postgres -d postgres >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "Error: postgres:17 container did not become ready in time." >&2
  exit 1
fi

# Pre-create Supabase and service roles referenced by RLS policies and grants in public/auth.
docker exec -i "$container_name" psql -U postgres -d postgres -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY[
    'anon', 'authenticated', 'service_role', 'authenticator',
    'supabase_admin', 'supabase_auth_admin', 'trackr_ingest', 'trackr_backup'
  ] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', r);
    END IF;
  END LOOP;
END;
$$;
CREATE SCHEMA IF NOT EXISTS extensions;
SQL

echo "Restoring dump into postgres:17..."
docker exec "$container_name" pg_restore \
  --no-owner \
  --no-privileges \
  --exit-on-error \
  --dbname=postgres \
  /backup/trackr.dump

echo "Verifying restored schemas and tables..."
docker exec -i "$container_name" psql -U postgres -d postgres -v ON_ERROR_STOP=1 <<'SQL'
DO $$
DECLARE
  missing_schemas text[];
  missing_tables text[];
  legacy_count integer;
BEGIN
  SELECT array_agg(s)
  INTO missing_schemas
  FROM unnest(ARRAY['public', 'auth', 'legacy']) AS s
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.schemata WHERE schema_name = s
  );

  IF missing_schemas IS NOT NULL THEN
    RAISE EXCEPTION 'Missing restored schemas: %', array_to_string(missing_schemas, ', ');
  END IF;

  SELECT array_agg(t)
  INTO missing_tables
  FROM unnest(ARRAY[
    'public.profiles',
    'public.jobs',
    'public.applications',
    'public.subscriptions',
    'public.ai_usage',
    'public.monitors',
    'auth.users'
  ]) AS t
  WHERE to_regclass(t) IS NULL;

  IF missing_tables IS NOT NULL THEN
    RAISE EXCEPTION 'Missing expected restored tables: %', array_to_string(missing_tables, ', ');
  END IF;

  SELECT count(*)
  INTO legacy_count
  FROM information_schema.tables
  WHERE table_schema = 'legacy';

  RAISE NOTICE 'Verified schemas public, auth, legacy (legacy table count: %)', legacy_count;
END;
$$;

SELECT table_schema, count(*) AS table_count
FROM information_schema.tables
WHERE table_schema IN ('public', 'auth', 'legacy')
GROUP BY table_schema
ORDER BY table_schema;
SQL

echo "Restore verification passed."
