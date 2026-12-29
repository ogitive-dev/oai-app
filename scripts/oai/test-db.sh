#!/usr/bin/env bash
# pgTAP tests of the database policies (supabase/tests/database), part of `pnpm test`.
# Runs on the local stack on the Docker host (docker-host.sh): starts it if needed, rebuilds the
# database from this checkout's migrations (local data is wiped), then runs the tests.
# Inside `docker-host.sh run` a failed `db reset` is retried (bin/supabase).
cd "$(dirname "$0")/../.." || exit 1
exec scripts/oai/docker-host.sh run -- sh -c '
  supabase start >/dev/null && supabase db reset && supabase test db
'
