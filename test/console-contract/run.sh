#!/usr/bin/env bash
#*********************************************************************
# Copyright (c) Intel Corporation 2026
# SPDX-License-Identifier: Apache-2.0
#*********************************************************************/
# Runs the Console contract test: starts PostgreSQL, Vault and Console (docker-compose.yml), waits until
# Console is healthy, runs `npm run test:contract` against them, writes the stack's logs into the work
# directory when anything fails, and always removes the stack (`docker compose down -v`, this project
# only). It never deletes files or directories itself.
#
# Usage: CONSOLE_IMAGE=<image> test/console-contract/run.sh <work-dir>
set -euo pipefail
# Never overwrite a file: log names carry a timestamp and the process id.
set -o noclobber

project_prefix="rps-console-contract"

if [ "$#" -lt 1 ] || [ -z "$1" ]; then
  echo "usage: CONSOLE_IMAGE=<image> $0 <work-dir>   (work-dir receives logs; it must exist)" >&2
  exit 2
fi
work_dir="$1"
if [ ! -d "$work_dir" ]; then
  echo "work directory '$work_dir' does not exist" >&2
  exit 2
fi
if [ -z "${CONSOLE_IMAGE:-}" ]; then
  echo "CONSOLE_IMAGE is not set: build Console from the branch under test (see README.md)" >&2
  exit 2
fi
project="${CONTRACT_PROJECT:-$project_prefix}"
# The runner removes its project's containers and volumes, so it only ever works on its own projects.
if ! [[ "$project" =~ ^${project_prefix}[a-z0-9_-]*$ ]]; then
  echo "CONTRACT_PROJECT '$project' must start with '$project_prefix' (then lower-case letters," \
    "digits, '-' or '_')" >&2
  exit 2
fi
# --wait-timeout needs Docker Compose v2.17 or later.
if ! command -v docker >/dev/null 2>&1; then
  echo "docker is not installed; this test needs Docker with Compose v2.17 or later" >&2
  exit 2
fi
compose_version="$(docker compose version --short 2>/dev/null || true)"
compose_version="${compose_version#v}"
compose_major="${compose_version%%.*}"
compose_minor="${compose_version#*.}"
compose_minor="${compose_minor%%.*}"
if ! [[ "$compose_major" =~ ^[0-9]+$ && "$compose_minor" =~ ^[0-9]+$ ]] ||
  [ "$compose_major" -lt 2 ] || { [ "$compose_major" -eq 2 ] && [ "$compose_minor" -lt 17 ]; }; then
  echo "Docker Compose v2.17 or later is required (found: '${compose_version:-none}')" >&2
  exit 2
fi

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(cd "$script_dir/../.." && pwd)"
postgres_port="${CONTRACT_POSTGRES_PORT:-55432}"
vault_port="${CONTRACT_VAULT_PORT:-58200}"
console_port="${CONTRACT_CONSOLE_PORT:-58181}"
vault_token="${CONTRACT_VAULT_TOKEN:-contract-root-token}"
export CONSOLE_IMAGE CONTRACT_POSTGRES_PORT="$postgres_port" CONTRACT_VAULT_PORT="$vault_port"
export CONTRACT_CONSOLE_PORT="$console_port" CONTRACT_VAULT_TOKEN="$vault_token"
run_id="$(date +%Y%m%dT%H%M%S)-$$"
compose_log="$work_dir/console-contract-compose-$run_id.log"
down_log="$work_dir/console-contract-down-$run_id.log"

compose() {
  docker compose --project-name "$project" --file "$script_dir/docker-compose.yml" "$@"
}

save_logs() {
  if compose logs --no-color --timestamps >"$compose_log" 2>&1; then
    echo "stack logs written to $compose_log" >&2
  else
    echo "WARNING: could not write the stack logs to $compose_log" >&2
  fi
}

# Runs from the EXIT trap; it never fails, so the script keeps the exit code it was leaving with.
stop_stack() {
  if ! compose down -v >"$down_log" 2>&1; then
    echo "WARNING: 'docker compose down -v' failed for project '$project'; see $down_log and" \
      "remove the project's containers and volumes by hand" >&2
  fi
}
trap stop_stack EXIT

# --wait returns once every service with a healthcheck (Console included) reports healthy.
if ! compose up --detach --wait --wait-timeout 240; then
  echo "the stack did not become healthy" >&2
  save_logs
  exit 1
fi

status=0
# Console only warns when it cannot write its key, so check for the key before running any test.
if command -v curl >/dev/null 2>&1; then
  if ! curl --silent --fail --noproxy '*' --header "X-Vault-Token: $vault_token" \
    "http://127.0.0.1:${vault_port}/v1/secret/data/keys" | grep '"default-security-key"' >/dev/null; then
    echo "Console did not write its encryption key to Vault (secret/data/keys, field" \
      "default-security-key); check the proxy settings and Console's log" >&2
    save_logs
    exit 1
  fi
else
  echo "note: curl not found; skipping the check that Console wrote its key to Vault" >&2
fi

(
  cd "$repo_dir"
  # Keep the tests' own requests to 127.0.0.1 off any host proxy.
  export NO_PROXY="${NO_PROXY:+$NO_PROXY,}localhost,127.0.0.1"
  export no_proxy="${no_proxy:+$no_proxy,}localhost,127.0.0.1"
  export RPS_CONSOLE_MODE=true
  export RPS_CONNECTION_STRING="postgresql://contract:contract@127.0.0.1:${postgres_port}/consoledb"
  export RPS_VAULT_ADDRESS="http://127.0.0.1:${vault_port}"
  export RPS_VAULT_TOKEN="$vault_token"
  # Console's SECRETS_PATH in docker-compose.yml: the key is at secret/data/keys.
  export RPS_SECRETS_PATH="secret/data/"
  export CONSOLE_CONTRACT_URL="http://127.0.0.1:${console_port}"
  npm run test:contract
) || status=$?

if [ "$status" -ne 0 ]; then
  save_logs
fi
exit "$status"
