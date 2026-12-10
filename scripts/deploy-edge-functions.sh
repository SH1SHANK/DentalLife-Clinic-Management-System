#!/usr/bin/env bash
# Deploy every edge function with the current repo source (origin-aware CORS).
# Requires a Supabase CLI session that owns project ivuxbezewdyteqzeizvx.
# The CLI version is pinned for reproducible deploys (override with SUPABASE_CLI_VERSION):
#   supabase login && supabase link --project-ref ivuxbezewdyteqzeizvx
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT_REF="${SUPABASE_PROJECT_REF:-ivuxbezewdyteqzeizvx}"
CLI_VERSION="${SUPABASE_CLI_VERSION:-3.5.0}"

deploy() {
  local slug="$1"; shift
  echo "→ deploying ${slug}"
  npx --yes "supabase@${CLI_VERSION}" functions deploy "$slug" --remote="$PROJECT_REF" --yes "$@"
}

# JWT verification stays on for user-facing functions.
deploy google-calendar-status
deploy google-calendar-connect
deploy google-calendar-disconnect
deploy google-calendar-retry
deploy list-access-requests
deploy approve-access-request
deploy reject-access-request
deploy manage-staff
deploy complete-account-setup
deploy operational-diagnostics

# These authenticate themselves: OAuth callback, worker secret, public access request.
deploy google-calendar-callback --no-verify-jwt
deploy google-calendar-worker --no-verify-jwt
deploy submit-access-request --no-verify-jwt
deploy patient-file-cleanup --no-verify-jwt
deploy patient-file-reconciliation --no-verify-jwt
deploy patient-file-retry-deletion

echo "Done. Verify CORS with:"
echo "  curl -si -X OPTIONS https://${PROJECT_REF}.supabase.co/functions/v1/google-calendar-status \\"
echo "    -H 'Origin: http://localhost:5173' -H 'Access-Control-Request-Method: GET' | grep -i access-control"
