#!/usr/bin/env bash
# Local Supabase runs on the shared Docker host (docker-host), not on this machine. The Supabase CLI
# still runs here; this file makes that work and keeps OAI inside its own slot on the host
# (project id `oai-app`, port block 55500-55599; the host's registry is in its playbook):
#   - DOCKER_HOST points at the host over SSH,
#   - the stack gets our project id and ports through the environment (supabase/config.toml is not
#     edited for this), with analytics off (the log collector needs a Docker socket the CLI does
#     not pass over SSH),
#   - the folders the CLI bind-mounts (functions, snippets, tests, templates) are copied to the
#     same absolute path on the host, where the Docker daemon looks for them,
#   - an SSH tunnel forwards our ports to 127.0.0.1 here, because the CLI and the app talk to
#     127.0.0.1. Nothing else may listen on those ports locally: whatever does would receive the
#     CLI's commands (a reset included), so `up` refuses to continue.
#
#   scripts/oai/docker-host.sh run -- <cmd...>  environment + mirror + tunnel, then the command
#   scripts/oai/docker-host.sh sync             copy the mounted folders again (after editing them)
#   scripts/oai/docker-host.sh up               mirror + tunnel only
#   scripts/oai/docker-host.sh down             close the tunnel (containers keep running)
#   scripts/oai/docker-host.sh status
#
# The host is set up once, outside this script (key login, a shared SSH connection for it in
# ~/.ssh/config, a writable mirror root). This script changes nothing in ~/.ssh.
#
# Local mode: when this script runs on the Docker host itself (its short hostname matches the host
# in OAI_DOCKER_SSH, or OAI_DOCKER_LOCAL=1), it uses the local Docker daemon: no SSH, no
# tunnel. Containers cannot follow the symlinks under functions/_shared (they point outside the
# mounted folder), so the CLI works from a local mirror instead (SUPABASE_WORKDIR, see
# dh_local_mirror): functions/ is a copy with the links resolved, everything else in supabase/
# links back to this checkout, so migrations, seed, tests and .temp are the checkout's own.
# One checkout at a time uses the stack: all worktrees share the project id and the ports.

# A failed local `tar` must fail the sync, not only a failed `ssh`.
set -o pipefail

DH_SSH="${OAI_DOCKER_SSH:-user@docker-host}"
DH_PROJECT_ID="oai-app"
DH_PORT_BASE=55500
DH_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DH_SOCK="${HOME}/.cache/oai-app/dh-tunnel.sock"
# The server's Postgres image. The CLI 2.95.4 default, 17.6.1.106,
# crashes the whole database when anon, authenticated or service_role calls a function it may not
# execute (supabase/postgres#2124, fixed in 17.6.1.113).
DH_POSTGRES_VERSION="17.6.1.136"
# Folders of supabase/ the CLI bind-mounts into containers. Never the whole folder: supabase/.temp
# and .env files hold credentials and must not leave this machine.
DH_MOUNTED="functions snippets tests templates"
# The ones whose host copy must match this checkout exactly (see dh_sync).
DH_CLEARED="functions tests templates"

dh_ports() { seq $((DH_PORT_BASE + 20)) $((DH_PORT_BASE + 29)); }

# Local mode: one mirror per checkout (worktrees get their own).
DH_LOCAL_MIRROR="${HOME}/.cache/oai-app/local-mirror/$(printf '%s' "$DH_ROOT" | sha1sum | cut -c1-12)"

# True when the Docker daemon is on this machine.
dh_is_local() {
  [ "${OAI_DOCKER_LOCAL:-}" = "1" ] && return 0
  local host="${DH_SSH#*@}"
  host="${host%%.*}"
  case "$(printf '%s' "$host" | tr '[:upper:]' '[:lower:]')" in
    localhost | 127 | "$(hostname -s | tr '[:upper:]' '[:lower:]')") return 0 ;;
  esac
  return 1
}

# The CLI takes the database image version from this ignored file (`supabase link` writes it too).
dh_pin_postgres() {
  mkdir -p "$DH_ROOT/supabase/.temp" &&
    printf '%s' "$DH_POSTGRES_VERSION" >"$DH_ROOT/supabase/.temp/postgres-version"
}

# Exports the environment every Supabase CLI command, Docker command and local client needs.
dh_env() {
  if dh_is_local; then
    unset DOCKER_HOST
    # The CLI works from the mirror; `supabase functions new` would write there and be lost, so
    # create functions in supabase/functions of the checkout by hand.
    export SUPABASE_WORKDIR="$DH_LOCAL_MIRROR"
  else
    export DOCKER_HOST="ssh://$DH_SSH"
  fi
  # The local stack needs no secrets: with this the CLI leaves .env.local unread.
  export SUPABASE_ENV=test
  export SUPABASE_PROJECT_ID="$DH_PROJECT_ID"
  export SUPABASE_ANALYTICS_ENABLED=false
  export SUPABASE_DB_SHADOW_PORT=$((DH_PORT_BASE + 20))
  export SUPABASE_API_PORT=$((DH_PORT_BASE + 21))
  export SUPABASE_DB_PORT=$((DH_PORT_BASE + 22))
  export SUPABASE_STUDIO_PORT=$((DH_PORT_BASE + 23))
  export SUPABASE_INBUCKET_PORT=$((DH_PORT_BASE + 24))
  export SUPABASE_INBUCKET_SMTP_PORT=$((DH_PORT_BASE + 25))
  export SUPABASE_INBUCKET_POP3_PORT=$((DH_PORT_BASE + 26))
  export SUPABASE_ANALYTICS_PORT=$((DH_PORT_BASE + 27))
  export SUPABASE_EDGE_RUNTIME_INSPECTOR_PORT=$((DH_PORT_BASE + 28))
  export SUPABASE_DB_POOLER_PORT=$((DH_PORT_BASE + 29))
  # Vite gives the process environment priority over .env files.
  export VITE_SUPABASE_URL="http://127.0.0.1:$SUPABASE_API_PORT"
  # bin/supabase wraps the CLI: it retries a `db reset` that the gateway broke. A nested `run`
  # keeps the path found by the outer one, which is the real CLI.
  export OAI_SUPABASE_CLI="${OAI_SUPABASE_CLI:-$(command -v supabase)}"
  export PATH="$DH_ROOT/scripts/oai/bin:$PATH"
}

dh_reachable() {
  if dh_is_local; then
    env -u DOCKER_HOST docker info >/dev/null 2>&1
  else
    ssh -o BatchMode=yes -o ConnectTimeout=5 "$DH_SSH" true >/dev/null 2>&1
  fi
}

dh_require_host() {
  dh_reachable && return 0
  if dh_is_local; then
    echo "==> docker-host: the local Docker daemon does not answer (local mode, $(hostname -s))" >&2
  else
    echo "==> docker-host: $DH_SSH is not reachable over SSH (off, asleep, or not on this network)" >&2
  fi
  return 1
}

dh_tunnel_alive() { ! dh_is_local && ssh -S "$DH_SOCK" -O check "$DH_SSH" >/dev/null 2>&1; }

# Copies the bind-mounted folders to the same absolute path on the host, without any .env file.
# Run again after changing one of them: the containers see the host's copy, not this checkout.
# Every `run` calls this too, possibly while containers have the folders mounted, so only their
# contents are replaced: a recreated folder would show up empty in a running container. Snippets
# are only added to, because Studio saves new ones on the host.
dh_sync() {
  local src="$DH_ROOT/supabase" quoted item items=()
  if [ ! -f "$src/config.toml" ]; then
    echo "==> docker-host: no supabase/config.toml under $DH_ROOT" >&2
    return 1
  fi
  dh_is_local && { dh_local_mirror; return; }
  for item in $DH_MOUNTED; do
    [ -d "$src/$item" ] && items+=("$item")
  done
  quoted=$(printf '%q' "$src")
  # The remote side touches only the mounted folders, inside this checkout's mirror. All of them
  # are created, even when empty: the Docker daemon would otherwise create a missing one as root.
  if ! {
    if [ "${#items[@]}" -gt 0 ]; then
      # -h copies what a symlink points to: functions/_shared/contract is packages/shared/src.
      COPYFILE_DISABLE=1 tar -C "$src" -h --no-xattrs --exclude '.env*' -cf - "${items[@]}"
    else
      # An empty archive.
      COPYFILE_DISABLE=1 tar -cf - -T /dev/null
    fi
  } | ssh "$DH_SSH" "mkdir -p $quoted && cd $quoted && mkdir -p $DH_MOUNTED && find $DH_CLEARED -mindepth 1 -delete && tar -xf -"; then
    echo "==> docker-host: could not copy the mounted folders to $DH_SSH:$src" >&2
    echo "    The mirror root on the host must exist and belong to the SSH user (Docker host playbook)." >&2
    return 1
  fi
}

# Local mode. Builds $DH_LOCAL_MIRROR/supabase: functions/ as a copy with symlinks resolved
# (contents replaced, folder kept, like dh_sync does on the host), every other entry of supabase/
# as a symlink to the checkout. Docker resolves those links when it mounts tests, snippets and
# templates, and the CLI reads and writes migrations, seed and .temp in the checkout itself.
dh_local_mirror() {
  local src="$DH_ROOT/supabase" dst="$DH_LOCAL_MIRROR/supabase" entry name
  mkdir -p "$dst/functions" || return 1
  for entry in "$dst"/* "$dst"/.[!.]*; do
    [ -L "$entry" ] && [ ! -e "$src/$(basename "$entry")" ] && rm -f "$entry"
  done
  for entry in "$src"/* "$src"/.[!.]*; do
    [ -e "$entry" ] || continue
    name=$(basename "$entry")
    case "$name" in functions | .env*) continue ;; esac
    ln -sfn "$entry" "$dst/$name" || return 1
  done
  find "$dst/functions" -mindepth 1 -delete || return 1
  if [ -d "$src/functions" ] &&
    ! tar -C "$src" -h --no-xattrs --exclude '.env*' -cf - functions | tar -C "$dst" -xf -; then
    echo "==> docker-host: could not copy supabase/functions to the local mirror $dst" >&2
    return 1
  fi
}

# Local mode: refuses when one of our ports is published by another project's container or held
# by a program that is not one of our containers (it would receive the CLI's commands).
dh_up_local() {
  local port owner ours
  ours=$(docker ps --filter "label=com.supabase.cli.project=$DH_PROJECT_ID" --format '{{.Ports}}')
  for port in $(dh_ports); do
    owner=$(docker ps --format '{{.Label "com.supabase.cli.project"}}|{{.Names}}|{{.Ports}}' |
      awk -F'|' -v p=":$port->" -v me="$DH_PROJECT_ID" 'index($3, p) && $1 != me {print $2; exit}')
    if [ -n "$owner" ]; then
      echo "==> docker-host: port $port is published by container $owner of another project. Stop it and run again." >&2
      return 1
    fi
    if ss -ltnH "sport = :$port" | grep -q . && ! printf '%s' "$ours" | grep -q ":$port->"; then
      echo "==> docker-host: local port $port is taken by a program outside this stack ($(ss -ltnpH "sport = :$port" | head -1)). Free the port and run again." >&2
      return 1
    fi
  done
}

# Mirror, then tunnel. Refuses when a local program listens on one of our ports.
dh_up() {
  local port holder forwards=()
  dh_require_host || return 1
  dh_sync || return 1
  if dh_is_local; then
    dh_up_local
    return
  fi
  dh_tunnel_alive && return 0
  mkdir -p "$(dirname "$DH_SOCK")"
  rm -f "$DH_SOCK"
  for port in $(dh_ports); do
    holder=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | sed -n '2p')
    if [ -n "$holder" ]; then
      echo "==> docker-host: local port $port is taken (${holder%% *}); the CLI would talk to that program instead of the host. Free the port and run again." >&2
      return 1
    fi
    forwards+=(-L "127.0.0.1:$port:127.0.0.1:$port")
  done
  # ControlPersist=no: a persist timeout from ~/.ssh/config must not close the tunnel. The output
  # goes to a file so a caller that captures ours is not kept waiting by the background process.
  if ! ssh -fN -M -S "$DH_SOCK" -o ControlPersist=no -o ExitOnForwardFailure=yes \
    -o ServerAliveInterval=30 "${forwards[@]}" "$DH_SSH" >/dev/null 2>"$DH_SOCK.log"; then
    cat "$DH_SOCK.log" >&2
    echo "==> docker-host: could not open the SSH tunnel to $DH_SSH" >&2
    return 1
  fi
}

dh_down() {
  dh_tunnel_alive && ssh -S "$DH_SOCK" -O exit "$DH_SSH" >/dev/null 2>&1
  return 0
}

dh_status() {
  local reachable="NOT reachable"
  dh_reachable && reachable="reachable"
  if dh_is_local; then
    echo "host:     local Docker on $(hostname -s) (local mode, $reachable)"
    echo "project:  $DH_PROJECT_ID, ports $((DH_PORT_BASE + 20))-$((DH_PORT_BASE + 29)) (API $((DH_PORT_BASE + 21)), db $((DH_PORT_BASE + 22)), Studio $((DH_PORT_BASE + 23)))"
    echo "tunnel:   not needed"
    echo "mirror:   $DH_LOCAL_MIRROR/supabase (functions copied, the rest linked to the checkout)"
    [ "$reachable" = "reachable" ] || return 1
    echo "containers:"
    env -u DOCKER_HOST docker ps --filter "label=com.supabase.cli.project=$DH_PROJECT_ID" --format '  {{.Names}}  {{.Status}}'
    return
  fi
  echo "host:     $DH_SSH ($reachable)"
  echo "project:  $DH_PROJECT_ID, ports $((DH_PORT_BASE + 20))-$((DH_PORT_BASE + 29)) (API $((DH_PORT_BASE + 21)), db $((DH_PORT_BASE + 22)), Studio $((DH_PORT_BASE + 23)))"
  echo "tunnel:   $(dh_tunnel_alive && echo open || echo closed)"
  echo "mirror:   $DH_SSH:$DH_ROOT/supabase ($DH_MOUNTED)"
  [ "$reachable" = "reachable" ] || return 1
  echo "containers:"
  ssh "$DH_SSH" "docker ps --filter label=com.supabase.cli.project=$DH_PROJECT_ID --format '  {{.Names}}  {{.Status}}'"
}

dh_usage() {
  echo "usage: docker-host.sh run -- <command...> | sync | up | down | status" >&2
}

case "${1:-}" in
  run)
    shift
    [ "${1:-}" = "--" ] && shift
    [ "$#" -gt 0 ] || { dh_usage; exit 2; }
    dh_env
    dh_pin_postgres || exit 1
    dh_up || exit 1
    # An idle Mac falls asleep during an unattended run (a team check). The Docker SSH
    # connections die, the CLI hangs, and a half-done reset leaves a database without `oai` that
    # `supabase start` cannot start again (`supabase stop --no-backup` removes it).
    if command -v caffeinate >/dev/null; then
      exec caffeinate -is "$@"
    fi
    "$@"
    ;;
  sync) dh_require_host && dh_sync ;;
  up) dh_up ;;
  down) dh_down ;;
  status) dh_status ;;
  *)
    dh_usage
    exit 2
    ;;
esac
