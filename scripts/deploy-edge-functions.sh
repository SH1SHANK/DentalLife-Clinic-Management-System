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

# Stamp the release the Edge PostHog adapter reports: short git SHA,
# matching VITE_APP_BUILD_ID and the source-map release version, so
# release-over-release error comparison covers Edge Functions too.
# (Secrets list output may include values; keep it off stdout.)
RELEASE_SHA="$(git rev-parse --short HEAD)"
echo "→ setting POSTHOG_RELEASE=${RELEASE_SHA}"
npx --yes "supabase@${CLI_VERSION}" secrets set "POSTHOG_RELEASE=${RELEASE_SHA}" --project-ref "$PROJECT_REF" --yes >/dev/null
npx --yes "supabase@${CLI_VERSION}" secrets list --project-ref "$PROJECT_REF" 2>/dev/null \
  | grep -q "POSTHOG_RELEASE" || { echo "POSTHOG_RELEASE read-back failed" >&2; exit 1; }

# JWT verification stays on except the public access-request endpoint,
# which validates input and rate-limits through the submit RPC instead.
deploy clinic-invitations
deploy google-calendar
deploy patient-files-r2
deploy submit-access-request --no-verify-jwt
deploy posthog-tunnel --no-verify-jwt
deploy support-notify --no-verify-jwt
