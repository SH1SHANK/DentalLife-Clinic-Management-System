#!/usr/bin/env bash
# Use only during an approved cutover. Never default to the linked project.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT_REF="${SUPABASE_PROJECT_REF:?Set the approved Supabase project reference}"
CLI_VERSION="${SUPABASE_CLI_VERSION:-3.6.0}"

deploy() {
  local slug="$1"; shift
  echo "→ deploying ${slug}"
  npx --yes "supabase@${CLI_VERSION}" functions deploy "$slug" --remote="$PROJECT_REF" --yes "$@"
}

# JWT verification stays on except the public access-request endpoint,
# which validates input and rate-limits through the submit RPC instead.
deploy clinic-invitations
deploy google-calendar
deploy patient-files-r2
deploy submit-access-request --no-verify-jwt
deploy posthog-tunnel --no-verify-jwt
deploy support-notify --no-verify-jwt
