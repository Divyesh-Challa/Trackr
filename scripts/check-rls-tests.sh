#!/usr/bin/env bash
# Every table a migration creates in schema public must be named in a pgTAP test under supabase/tests.
# CI mode:   BASE_REF=main scripts/check-rls-tests.sh   (only migrations this PR adds)
# Full mode: scripts/check-rls-tests.sh                 (every migration; used to check the baseline)
# Tables that predate the rule are listed in scripts/rls-tests-baseline.txt.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

if [ -n "${BASE_REF:-}" ]; then
  files=$(git diff --name-only --diff-filter=A "origin/${BASE_REF}...HEAD" -- 'supabase/migrations/*.sql')
else
  files=$(ls supabase/migrations/*.sql)
fi
if [ -z "$files" ]; then
  echo "No new migrations to check."
  exit 0
fi

# shellcheck disable=SC2086
tables=$(cat $files | grep -ioE 'create table( if not exists)? +public\.[a-z_0-9]+' | sed -E 's/.*public\.//' | tr 'A-Z' 'a-z' | sort -u || true)
fail=0
for t in $tables; do
  if grep -qx "$t" scripts/rls-tests-baseline.txt 2>/dev/null; then continue; fi
  if ! grep -qwi -- "$t" supabase/tests/*.test.sql; then
    echo "error: table public.$t has no pgTAP coverage. Mention it in a supabase/tests/*.test.sql file (RLS isolation test)."
    fail=1
  fi
done
if [ "$fail" -eq 0 ]; then
  echo "RLS test coverage OK ($(echo "$tables" | wc -w | tr -d ' ') tables checked)."
fi
exit "$fail"
