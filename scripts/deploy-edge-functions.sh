#!/usr/bin/env bash
# Use only during an approved cutover. Never default to the linked project.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT_REF="${SUPABASE_PROJECT_REF:?Set the approved Supabase project reference}"
CLI_VERSION="${SUPABASE_CLI_VERSION:-3.5.0}"

deploy() {
  local slug="$1"; shift
  echo "→ deploying ${slug}"
  npx --yes "supabase@${CLI_VERSION}" functions deploy "$slug" --remote="$PROJECT_REF" --yes "$@"
}

# JWT verification stays on for user-facing functions.
deploy manage-staff
deploy google-calendar
deploy patient-files-r2

# Google redirects without a Supabase JWT. The callback consumes one-use state.
deploy google-calendar-callback --no-verify-jwt
