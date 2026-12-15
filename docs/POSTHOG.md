# PostHog integration — Phase 0 preparation

Status: **preparation only.** No PostHog SDK is installed, no code
sends events, and production ingestion must stay at zero until the
privacy review described here is completed and a later phase is
explicitly authorized. This document is the contract for those
phases.

## Project identity (verified 2026-12-15)

- Project: `819325` ("Default project"), US Cloud
  (`https://us.posthog.com`, ingestion `https://us.i.posthog.com`).
- Created 2026-12-15; `app_urls` contains the production origin
  `https://dentallife-hospital-management-system.pages.dev` —
  ownership/mapping verified via `hog api call project-get`.
- Events ingested at verification: 0.
- CLI access: `hog` 1.3.1 (`~/.local/bin/hog` + `hog-worker`),
  delegated OAuth login bound to this single project, token in the
  OS keychain (auto-renewing). Repository config is `posthog.json`
  at the repo root (`host` + `projectId` only — never put keys in
  it; validated with `hog config check`).
- MCP: `posthog` remote server (`https://mcp.posthog.com/mcp`)
  registered for OpenCode in the user config; each agent completes
  its own OAuth on first connect. The owner's separate ChatGPT
  PostHog connector is untouched.
- Skills: nine PostHog skills installed under `.agents/skills/`
  (`instrument-product-analytics`, `instrument-web-analytics`,
  `instrument-error-tracking`, `instrument-feature-flags`,
  `audit-autocapture`, `auditing-tracking-coverage`,
  `authoring-error-tracking-alerts`, `building-a-dashboard`,
  `querying-posthog-data`). Survey skills are deliberately deferred
  (patient-facing surface; needs its own privacy review).

## Privacy settings applied at project level (2026-12-15)

Applied via `hog api call project-settings-update --confirm` and
verified by read-back (`project-get`):

| Setting | Before | After |
| --- | --- | --- |
| `autocapture_opt_out` | false (autocapture on) | **true** |
| `capture_console_log_opt_in` | true | **false** |
| `heatmaps_opt_in` | true | **false** |
| `anonymize_ips` | false | **true** (drops IP at ingestion) |
| `autocapture_web_vitals_opt_in` | true | **false** |
| `capture_performance_opt_in` | true | **false** |
| `session_recording_opt_in` | false | **false** (unchanged; replay stays off) |
| `capture_dead_clicks` | false | false (unchanged) |

Server-side settings are only half the boundary. The future SDK
configuration must additionally enforce, in code: autocapture fully
off (`autocapture: false`), element/form masking on, no
`$set`-style property leakage, route normalization (patient/record
ids replaced by route patterns), and **no URL query strings** in any
event. Patient identifiers and clinical information must never be
sent — event properties come only from the approved typed registry
below.

## Sentry inventory (migration baseline — Sentry stays in place)

- Packages: `@sentry/react` ^11.27.0 (runtime, lazy-loaded),
  `@sentry/vite-plugin` ^11.27.0 (dev; uploads source maps only when
  `SENTRY_AUTH_TOKEN` is present in the build environment).
- Init: `src/infrastructure/sentry.ts` — errors + tracing (10% prod
  sampling) + warn/error logs, `dataCollection` all off, aggressive
  free-text scrubbing (phone/email/OP), transaction UUID
  parameterisation, feature-tagged `captureHandledError` (consumers:
  appointments API, patient-files API).
- Error boundaries: `src/app/App.tsx` (`ErrorBoundary`),
  `src/app/guards.tsx` (onboarding-gate fallback boundary).
- Transport: same-origin tunnel Edge Function `sentry-tunnel`
  (`verify_jwt: false`, project-validated envelope relay, byte-capped)
  — this is why CSP `connect-src` needs no Sentry host.
- Release metadata: release = build id (git SHA via
  `VITE_APP_BUILD_ID`); `VITE_SENTRY_RELEASE` unset in local env.
- Backend: `supabase/functions/_shared/sentry.ts` scrub parity via
  `clinic-edge.ts`; Edge secrets `SENTRY_DSN`, `SENTRY_PROJECT_ID`,
  `SENTRY_RELEASE` (set at deploy time).
- CI: no Sentry references in `.github/workflows/ci.yml` — source
  maps are uploaded only from local builds carrying the token.
- CSP (`public/_headers`): `connect-src 'self'` + Supabase + R2
  hosts. PostHog ingestion host is **not** present yet.
- Docs: SECURITY.md, EDGE_FUNCTIONS.md, ARCHITECTURE.md,
  getting-started/environment.md.

## Phase 1+ architecture contracts (decided, not yet implemented)

1. One browser PostHog client, lazy-loaded like Sentry; initialized
   only with a public project key in frontend env. No-op when
   unconfigured.
2. One isolated backend instrumentation boundary if server events
   are ever needed (Edge `_shared`), mirroring `clinic-edge.ts`.
3. One typed analytics event registry (event names + allowed
   properties as TypeScript types, validated before capture);
   `hog schema` can generate the typed client from the registry.
4. One telemetry/error adapter so app code calls DentalLife
   telemetry functions, never PostHog directly — a future provider
   swap stays local.
5. Identity: reset/alias on sign-out and account switch (mirror the
   session-suspension fencing); never identify with email or
   clinical identifiers — the opaque staff id only, and only if the
   privacy review approves person profiles at all (default: cookieless
   anonymous `$device_id` with no person profile).
6. Release/environment tagging reuses the build id (`release`) and
   an explicit `environment` (`production`/`development`).
7. Transport: decide explicitly — add `https://us.i.posthog.com`
   to CSP `connect-src`, or proxy through a same-origin Edge tunnel
   exactly like `sentry-tunnel` (recommended: keeps CSP tight and
   gives a scrubbing chokepoint).
8. Graceful degradation: any PostHog failure must be invisible to
   clinical workflows (fire-and-forget, never awaited).

## Owner-only remaining steps

- Restart the coding agent once so the `posthog` MCP server loads,
  and approve its OAuth prompt on first connect (project 819325).
- Nothing else: CLI auth, config, skills, MCP registration and
  project privacy settings are complete. Phase 1 (SDK install +
  instrumentation) must not start until the privacy review above is
  signed off.
