#!/usr/bin/env bash
# Shared helpers for the local Supabase integration scripts.
#
# Resolves the connection details of the isolated local Supabase stack and
# refuses to run against anything that is not loopback or a local Supabase
# database container.

resolve_local_supabase() {
  local stack_flag=()
  if [ -n "${SUPABASE_STACK:-}" ]; then
    stack_flag=(--stack "$SUPABASE_STACK")
  fi

  local json
  if ! json=$(supabase status "${stack_flag[@]}" --output-format json 2>/dev/null); then
    echo "ERROR: 'supabase status' failed. Start the local stack first." >&2
    return 1
  fi

  eval "$(printf '%s' "$json" | node -e '
let s = "";
process.stdin.on("data", (d) => (s += d)).on("end", () => {
  const env = (JSON.parse(s).env) || {};
  const pairs = [
    ["API_URL", env.API_URL],
    ["ANON_KEY", env.ANON_KEY],
    ["SERVICE_ROLE_KEY", env.SERVICE_ROLE_KEY],
    ["DB_URL", env.DB_URL],
  ];
  for (const [key, value] of pairs) {
    process.stdout.write(key + "=" + JSON.stringify(value || "") + "\n");
  }
});')"

  if [ -z "${API_URL:-}" ] || [ -z "${ANON_KEY:-}" ] || [ -z "${SERVICE_ROLE_KEY:-}" ]; then
    echo "ERROR: could not resolve API_URL / keys from the local stack." >&2
    return 1
  fi

  local api_host db_host
  api_host=$(printf '%s' "$API_URL" | sed -n 's#^[^:]*://\([^:/]*\).*#\1#p')
  case "$api_host" in
    *.supabase.co|*.supabase.com)
      echo "ERROR: refusing to run against a hosted Supabase project: $API_URL" >&2
      return 1
      ;;
  esac
  case "$api_host" in
    127.0.0.1|localhost|"[::1]") ;;
    *)
      echo "ERROR: refusing to run against non-loopback API URL: $API_URL" >&2
      return 1
      ;;
  esac

  DB_CONTAINER=""
  if [ -n "${DB_URL:-}" ] && command -v psql >/dev/null 2>&1; then
    db_host=$(printf '%s' "$DB_URL" | sed -n 's#^[^:]*://[^@]*@\([^:/]*\).*#\1#p')
    case "$db_host" in
      *.supabase.co|*.supabase.com)
        echo "ERROR: refusing to run against a hosted Supabase database: $db_host" >&2
        return 1
        ;;
    esac
    case "$db_host" in
      127.0.0.1|localhost|"[::1]") ;;
      *)
        echo "ERROR: refusing to run against non-loopback database host: $db_host" >&2
        return 1
        ;;
    esac
  else
    DB_URL=""
    local candidates
    candidates=$(docker ps --format '{{.Names}}|{{.Image}}' \
      | awk -F'|' 'tolower($2) ~ /\/postgres:/ && $1 ~ /-database-/ { print $1 }')
    if [ -z "$candidates" ]; then
      echo "ERROR: no local Supabase database container found. Run 'supabase start' first." >&2
      return 1
    fi
    DB_CONTAINER=$(printf '%s\n' "$candidates" | head -1)
  fi
}

# psql_run reads SQL from stdin and writes results to stdout.
# Every invocation is a separate PostgreSQL session.
psql_run() {
  if [ -n "$DB_URL" ]; then
    timeout "${SESSION_TIMEOUT:-90}" psql "$DB_URL" -X -q -t -A \
      -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f - 2>&1
  else
    timeout "${SESSION_TIMEOUT:-90}" docker exec -i "$DB_CONTAINER" \
      psql -U postgres -d postgres -X -q -t -A \
      -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f - 2>&1
  fi
}

# sql runs a single statement and returns its scalar output.
sql() { psql_run <<< "$1"; }
