#!/usr/bin/env bash
# Deploys the OAI Edge Functions to a self-hosted Supabase
# server. Run by the owner of the instance only (S4):
# agents never run it against the server.
#
#   infra/deploy-functions.sh                   deploy, restart the runtime, check
#   infra/deploy-functions.sh --stage <folder>  only write what would be sent (no server)
#
# Files travel as a tar archive over SSH stdin. Each function becomes one
# self-contained folder, so nothing unprefixed lands in the functions folder that
# all projects share:
#   volumes/functions/oai-chat/index.ts    entry, imports ./oai-chat/index.ts
#   volumes/functions/oai-chat/oai-chat/   supabase/functions/oai-chat
#   volumes/functions/oai-chat/_shared/    supabase/functions/_shared, symlinks followed
#
# The domain and the Supabase address come from config/instance.ts (Node 22.18+).
# Overrides: OAI_SSH_HOST (supabase), OAI_SUPABASE_URL.

set -euo pipefail

FUNCTIONS=(oai-chat oai-review) # Names keep the project prefix: the folder is shared.
SSH_HOST="${OAI_SSH_HOST:-supabase}"
REMOTE_DIR=/root/supabase-project/volumes/functions
CONTAINER=supabase-edge-functions
FOREIGN_ORIGIN=https://evil.example

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE="$ROOT/supabase/functions"

# A value of config/instance.ts. Nothing is deployed with a missing or an example one.
instance() {
  local value
  value=$(node --no-warnings --input-type=module -e \
    'const { INSTANCE } = await import(process.argv[1]); process.stdout.write(String(INSTANCE[process.argv[2]] ?? ""))' \
    "$ROOT/config/instance.ts" "$1") || {
    echo "==> deploy: cannot read config/instance.ts (needs Node 22.18 or newer)" >&2
    return 1
  }
  case "$value" in
    "" | *example.com*)
      echo "==> deploy: set \"$1\" in config/instance.ts (now: \"$value\")" >&2
      return 1
      ;;
  esac
  # The same check as the build, so a mistyped domain stops before the upload.
  if [ "$1" = domain ]; then
    # A workers.dev address has to start with the Worker name.
    local worker
    worker=$(instance worker) || return 1
    node --no-warnings --input-type=module -e \
      'const { wranglerFor } = await import(process.argv[1]); try { wranglerFor("", { domain: process.argv[2], worker: process.argv[3] }) } catch (error) { console.error(`==> deploy: ${error.message}`); process.exit(1) }' \
      "$ROOT/apps/web/build/instance.ts" "$value" "$worker" || return 1
  fi
  printf '%s' "$value"
}

usage() {
  echo "usage: infra/deploy-functions.sh [--stage <folder>]" >&2
}

# Writes the folders the server gets into $1. Only TypeScript is copied, so no
# .env file or note can slip in; -h copies what a symlink points to
# (_shared/contract is packages/shared/src, _shared/config is config/).
stage() {
  local target="$1" name
  for name in "${FUNCTIONS[@]}"; do
    mkdir -p "$target/$name"
    (cd "$SOURCE" && find -L "$name" _shared -type f -name '*.ts' ! -name '.*' -print0 |
      COPYFILE_DISABLE=1 tar -h --no-xattrs --null -T - -cf -) |
      tar -xf - -C "$target/$name"
    printf 'import "./%s/index.ts"\n' "$name" >"$target/$name/index.ts"
    # A broken symlink would drop these without any error from find.
    local needed
    for needed in "$name/index.ts" _shared/contract/index.ts _shared/config/models.ts; do
      if [ ! -s "$target/$name/$needed" ]; then
        echo "==> deploy: $needed is missing from the $name bundle" >&2
        return 1
      fi
    done
  done
}

# Sends one staged function and swaps it in. The old folder is removed only after
# the whole archive has arrived.
upload() {
  local staged="$1" name="$2"
  # Expanded here on purpose: the values are constants of this script.
  # shellcheck disable=SC2029
  COPYFILE_DISABLE=1 tar -C "$staged" --no-xattrs -cf - "$name" |
    ssh "$SSH_HOST" "set -e
      cd '$REMOTE_DIR'
      rm -rf '.$name.new'
      mkdir '.$name.new'
      tar --no-same-owner -xf - -C '.$name.new'
      test -s '.$name.new/$name/index.ts'
      rm -rf '$name'
      mv '.$name.new/$name' '$name'
      rmdir '.$name.new'"
}

# Status line and headers of a request, lowercased. Empty if nothing answered.
headers_of() {
  { curl -sS -D - -o /dev/null --max-time 20 "$@" || true; } | tr -d '\r' | tr '[:upper:]' '[:lower:]'
}

status_of() {
  awk 'NR == 1 { print $2 }' <<<"$1"
}

allowed_origin_of() {
  sed -n 's/^access-control-allow-origin: *//p' <<<"$1"
}

preflight() { # origin, url
  headers_of -X OPTIONS -H "Origin: $1" -H "Access-Control-Request-Method: POST" "$2"
}

# The gateway in front of the functions answers CORS by itself only if a name
# with no function behind it lets a foreign origin in, exactly as ours does.
gateway_answers_cors() { # reply of our function to the foreign preflight
  local made_up allowed
  made_up=$(preflight "$FOREIGN_ORIGIN" "$SUPABASE_URL/functions/v1/oai-no-such-function")
  allowed=$(allowed_origin_of "$made_up")
  [[ $(status_of "$made_up") == 2?? ]] &&
    { [ "$allowed" = "$FOREIGN_ORIGIN" ] || [ "$allowed" = "*" ]; } &&
    [ "$(status_of "$1")" = "$(status_of "$made_up")" ] &&
    [ "$(allowed_origin_of "$1")" = "$allowed" ]
}

failures=0
check() { # name, actual, expected
  if [ "$2" = "$3" ]; then
    echo "    ok    $1"
  else
    echo "    FAIL  $1: expected '$3', got '$2'"
    failures=$((failures + 1))
  fi
}

# Asks the deployed function from outside, as a browser would. Without a token
# nothing is saved or spent.
verify() {
  local url="$SUPABASE_URL/functions/v1/$1" reply=""
  echo "==> checking $url"
  for _ in $(seq 1 20); do
    reply=$(headers_of "$url")
    [ "$(status_of "$reply")" = 401 ] && break
    sleep 3
  done
  check "answers 401 without a token" "$(status_of "$reply")" 401
  # oai-review is called by the Cron Worker, not by a browser: it has no CORS.
  [ "$1" = oai-review ] && return 0

  local own foreign
  own=$(preflight "$APP_ORIGIN" "$url")
  foreign=$(preflight "$FOREIGN_ORIGIN" "$url")

  if gateway_answers_cors "$foreign"; then
    # The browser accepts any 2xx, but our own origin still has to be let in.
    local status allowed
    status=$(status_of "$own")
    allowed=$(allowed_origin_of "$own")
    [ "$allowed" = "*" ] && allowed="$APP_ORIGIN"
    check "preflight from $APP_ORIGIN passes" "${status/#2??/2xx}" 2xx
    check "and allows that origin" "$allowed" "$APP_ORIGIN"
    # Not next to a FAIL: the text promises a 401 and a good deploy.
    if [ "$failures" -eq 0 ]; then
      echo "    WARNING: the gateway in front of the functions answers CORS for every site."
      echo "    Sign-in still protects the function (401 without a token). This is not a"
      echo "    failed deploy. More: docs/reference/self-host-playbook.md, step 8."
    fi
    return 0
  fi

  check "preflight from $APP_ORIGIN passes" "$(status_of "$own")" 204
  check "and allows that origin" "$(allowed_origin_of "$own")" "$APP_ORIGIN"
  check "preflight from $FOREIGN_ORIGIN is refused" "$(status_of "$foreign")" 403
  check "and allows no origin" "$(allowed_origin_of "$foreign")" ""

  reply=$(headers_of -H "Origin: $FOREIGN_ORIGIN" "$url")
  check "a call from $FOREIGN_ORIGIN allows no origin" "$(allowed_origin_of "$reply")" ""
}

case "${1:-}" in
  --stage)
    [ "$#" -eq 2 ] || { usage; exit 2; }
    instance domain >/dev/null
    stage "$2"
    exit 0
    ;;
  "") [ "$#" -eq 0 ] || { usage; exit 2; } ;;
  -h | --help)
    usage
    exit 0
    ;;
  *)
    usage
    exit 2
    ;;
esac

domain=$(instance domain)
APP_ORIGIN="https://$domain"
SUPABASE_URL="${OAI_SUPABASE_URL:-}"
if [ -z "$SUPABASE_URL" ]; then
  SUPABASE_URL=$(instance supabaseUrl)
fi

commit=$(git -C "$ROOT" rev-parse --short HEAD)
if [ -n "$(git -C "$ROOT" status --porcelain -- supabase/functions packages/shared/src config)" ]; then
  commit="$commit plus uncommitted changes"
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
stage "$tmp"

echo "==> deploying ${FUNCTIONS[*]} ($commit) to $SSH_HOST:$REMOTE_DIR"
for name in "${FUNCTIONS[@]}"; do
  upload "$tmp" "$name"
done

# A running worker keeps the old code; the restart affects every project's functions.
echo "==> restarting $CONTAINER"
# shellcheck disable=SC2029
ssh "$SSH_HOST" "docker restart '$CONTAINER' >/dev/null"

# A Supabase update can put the 60 s default back, which cuts long answers.
echo "==> worker timeout in main/index.ts (must be 150 s, playbook §6.3):"
# shellcheck disable=SC2029
ssh "$SSH_HOST" "grep -n workerTimeoutMs '$REMOTE_DIR/main/index.ts'" ||
  echo "    WARNING: could not read it"

for name in "${FUNCTIONS[@]}"; do
  verify "$name"
done

if [ "$failures" -gt 0 ]; then
  echo "==> deploy: the files are on the server, but $failures check(s) failed" >&2
  echo "    Logs: ssh $SSH_HOST \"docker logs --tail 50 $CONTAINER\"" >&2
  exit 1
fi
echo "==> deploy: done"
