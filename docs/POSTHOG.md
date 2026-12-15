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

## Sentry inventory (migration baseline — retired in Phase 2, see below)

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

## Phase 1 foundation (implemented, branch `chore/posthog-phase0`)

SDK: `posthog-js` ^1.461.0, installed via npm. No product event
catalogue yet — one development-only synthetic check event exists
solely to prove transmission.

Implementation (`src/infrastructure/posthog/`):

- `client.ts` — lazy single-flight init (dynamic import, triggered
  from the Supabase client bootstrap exactly like Sentry, so
  app-layer files never import infrastructure). Missing
  `VITE_POSTHOG_KEY`: production no-op, development console error.
  SDK config disables autocapture, pageviews, pageleave, rageclick,
  exception autocapture, session recording and surveys;
  `person_profiles: "never"`, `persistence: "memory"` (the anonymous
  id never touches browser storage and rotates per session).
  Identity is deliberately anonymous: `identify()` is never called
  and no user-derived id (hashed or otherwise) is sent — in a
  single-clinic cohort a stable id would be effectively identifying.
  Role is likewise not sent in Phase 1 (the single super-admin role
  would identify a person by itself).
- `events.ts` — typed event registry + allowlist sanitizer.
  Unapproved keys and invalid values are dropped before capture.
- `route-context.ts` — route-template normalization (record ids,
  OP numbers and unknown segments collapse; query/hash stripped)
  and coarse device category. No user-agent parsing.
- `client.ts` `before_send` — defense in depth: strips
  `$current_url`, session-entry/referrer URL properties and
  `$raw_user_agent`, normalizes `$pathname` /
  `$session_entry_pathname` to route templates.
- `captureTelemetryError()` — manual, opt-in exception capture
  (secondary to Sentry; automatic capture stays off).
- `isTelemetryFlagEnabled()` — typed stub, always false (no flags
  approved yet).
- Identity reset: `AuthTelemetryBridge` (auth feature, exported via
  its public index) rotates the anonymous identity on sign-out,
  deactivation/blocked, and account switch. Same-user suspension
  resume does not reset.
- CSP: `https://us.i.posthog.com` added to `connect-src` only
  (SDK is bundled; no external scripts). No reverse proxy this
  phase (assess later on value/privacy grounds).
- Bundle: entry chunk unchanged in practice (68,830 → 68,963 B);
  SDK lands in a named lazy `posthog-sdk` chunk (348,705 B)
  **excluded from the PWA precache** (analytics is never needed
  offline); the 3.9 kB wrapper chunk stays precached like Sentry's.

Verified live (dev server + Ardia + HogQL read-back, 2026-12-15):
`foundation_synthetic_check` transmitted and ingested with
allowlisted properties only (`source`, `environment=development`,
`release=<build id>`, normalized `route_template`/`$pathname` —
a `/patients/<uuid>` deep link recorded `/patients/:id`), no
`$current_url`/referrer/user-agent, `$is_identified=false`,
recording disabled, fresh anonymous distinct id per session.
Residual: PostHog server-enriches `$geoip_*` city/region fields
from the client IP at ingestion (raw IP itself is dropped via
`anonymize_ips`); no project setting disables GeoIP enrichment —
accepted and documented here.

Deviations from the upstream instrumentation skill defaults, per
the Phase 1 privacy spec: no `identify()` on login, no reverse
proxy, no event catalogue beyond the synthetic check.

## Phase 2 — PostHog primary error tracking; Sentry retired

Capture paths (all manual/controlled — SDK exception autocapture
stays OFF by policy, because unhandled exception strings can embed
identifiers that only our sanitizer reliably removes):

- **React render errors**: app boundaries report via
  `shared/lib/telemetry-emit.ts`; the generated diagnostic id is
  shown in the user-facing diagnostic report and attached to the
  capture, so a user-reported id correlates with the issue.
- **JS runtime errors + unhandled rejections**: client-installed
  window handlers feeding the same sanitizer. Deploy-skew
  chunk-load failures and ResizeObserver noise are ignored (the
  in-app update prompt owns that path).
- **Handled feature errors**: `captureHandledError(error, feature)`
  from feature API layers, tagged `appointments` / `files` /
  `auth` / `google` / `global`. Expected validation failures are
  workflow outcomes and are never captured as exceptions.
- **Edge exceptions**: `_shared/posthog.ts` REST adapter (no
  supported PostHog Deno SDK exists), sanitized `$exception`
  payloads with the full SDK metadata shape, scheduled via
  `waitUntil`, source `edge` with the function slug.

Normalization: only sanitized copies are sent — message scrubbed
(phone/email/OP, URLs collapsed, ≤500 chars), error name
allowlisted, stack origins stripped with frame paths retained, no
`cause` chain, no form values, payloads, credentials or signed
URLs. `before_send` repeats the scrub for SDK-attached fields.

Transport: browser payloads go through the Supabase-origin
`posthog-tunnel` (token-validated, ingestion-path allowlist,
1 MiB cap, nothing logged, SDK headers forwarded so flag
evaluation authenticates) because client blockers drop direct
ingestion POSTs (verified `ERR_BLOCKED_BY_CLIENT`). No CSP host
allowance is needed for ingestion. One observed blocker pattern
also drops the SDK's canonical `/i/v0/e/` path at fetch level
while `/i/v0/e` passes (upstream accepts both), so the client
installs a narrowly scoped fetch rewrite for tunnel ingestion
URLs only (`rewritePosthogTunnelUrl`).

Source maps: production builds emit maps, then
`hog error-tracking process dist/assets --delete-after
--release-version <short-sha>` injects chunk IDs, uploads symbol
sets, and deletes the maps before deploy — maps are never public
assets. The release version is the git build id already carried
as the `release` super-property (verified end to end: 54 symbol
sets uploaded for the Phase 2 test build, release `aa42679`).
CI upload via `hog ci setup` (OIDC, owner-run one time) is
optional; the supported deploy path is the local build in
[RELEASE_PROCEDURE.md](RELEASE_PROCEDURE.md).

Alerts (created 2026-12-15 after dedupe against an empty list;
destinations explicitly approved by the owner):

- **GitHub** (connected integration): created / reopened / spiking,
  plus created scoped to `source=appointments|files|google`.
- **Email**: could not be created via API — `template-email` is
  internal-only and `sendEmail` is reserved to PostHog's own
  templates. Owner creates them in the UI: Error Tracking →
  Alerts → New alert → Email → the nominated address, with the
  same six trigger/filter combinations.

Sentry retired after parity verification: `@sentry/react` and
`@sentry/vite-plugin` uninstalled; `sentry.ts`, `sentry-tunnel`
and `_shared/sentry.ts` deleted; remote tunnel function deleted
and `SENTRY_*` secrets removed at cutover. Intentional
non-parity: tracing/performance capture and session replay remain
OFF by owner policy (Phase 0).

Verified during Phase 2: synthetic window errors captured
through the tunnel formed correctly grouped, sanitized issues
with release association (production smoke: issue
`synthetic-prod-smoke-error-8`, `environment=production`,
`release=<build sha>`); the REST adapter payload shape matches
SDK `captureException` metadata ($exception_list/types/values)
and its errors landed as issues via the tunnel. Two transport
defects were found and fixed in verification: client blockers
drop the SDK's `/i/v0/e/` path (fetch shim rewrites it), and SDK
capture bodies are raw gzipped bytes (tunnel extracts the token
from compressed bodies, forwards byte-identical). Stack
symbolication is wired (chunk IDs injected, 52 symbol sets
uploaded for the cutover release) and server-side stack
processing resolved the synthetic frames; the synthetic error
originated outside app bundles, so bundle-frame resolution will
be confirmed by the first real production error. GitHub alert
delivery was enabled but no GitHub issue had been created within
the verification window — first real issue confirms end-to-end
delivery; check the function runs in PostHog if it does not
arrive (audit logs are paid-plan-only here).

## Phase 3 — product analytics, web analytics, web vitals

Event taxonomy (all properties are coarse enums, small integers, or
capped enum-like strings — the registry in
`src/infrastructure/posthog/events.ts` is the schema of record;
identifiers, search terms, clinical values, exact timestamps and
raw URLs are impossible by construction and unit-tested with
poisoned payloads):

| Event | Owner | Properties | Classification |
| --- | --- | --- | --- |
| `$pageview` (manual, normalized) | frontend | `route_template`, `route_class` (public/workspace) | web analytics |
| `onboarding_started` | frontend | `source` (first_run/replay) | activation |
| `onboarding_step_completed` | frontend | `step` 0–4, `chapter` enum | activation |
| `onboarding_skipped` | frontend | `at_step` 0–5 | activation |
| `onboarding_completed` | frontend | `landing` enum | activation |
| `first_workspace_action_completed` | frontend | `action` enum; fires once per user after tour completion | activation |
| `calendar_view_changed` | frontend | `view` enum (user switches only) | workflow |
| `appointment_reschedule_completed` | **backend-confirmed** (post-save landing only) | `via` drag/dialog | workflow |
| `appointment_resize_completed` | **backend-confirmed** | `via` drag | workflow |
| `appointment_range_selected` | frontend | `view` day/week | workflow |
| `calendar_quick_action_used` | frontend | `action` enum | workflow |
| `patient_search_performed` | frontend | `result_bucket`, `source=directory` (never the term) | clinical-adjacent aggregate |
| `patient_filter_applied` | frontend | `filter` enum | workflow |
| `visit_workflow_completed` | **backend-confirmed** (visit row persisted) | `origin` enum | clinical-adjacent aggregate |
| `treatment_workflow_completed` | **backend-confirmed** (patient save transaction) | `count_bucket` | clinical-adjacent aggregate |
| `command_palette_used` | frontend | `trigger` enum | productivity |
| `workspace_preference_changed` | frontend (settings choke point) | `key` enum, `value` ≤24 chars enum-like | productivity |
| `file_input_source_selected` | frontend | `input_source` enum | productivity |
| `file_upload_completed` | **backend-confirmed** (per-file promote) | `input_source`, `outcome` | productivity |
| `support_request_submitted` | frontend (after submit accepted) | `source=access_request` | support |
| `help_surface_opened` | frontend | `surface=shortcuts` | support |

Web analytics: one manual `$pageview` per route change with
normalized `route_template` + `route_class`, plus `$pageleave`
(SDK) for session duration. No SDK pageview autocapture (would
double-count), no `$current_url` (stripped in `before_send` and
denylisted). Public routes (`/`, `/privacy`, `/terms`,
`/invite/accept`, `/reset-password` flow) classify as `public`;
everything authenticated is `workspace`. Web vitals: LCP/INP/CLS
only (`capture_performance.web_vitals`), attribution off,
network-timing events off — numeric metrics only, no URLs.

Privacy operations: browser Do-Not-Track / Global Privacy Control
disables telemetry entirely (silent). Development and synthetic
events carry `environment=development` / the synthetic-check name
and are filtered out of production insights by that property.
Project event retention is the plan default (12 months; first
cleanup pass 2027-01-03) — no patient-level data exists in
PostHog to retain beyond aggregates. There is no consent banner:
this is a staff-only authenticated workspace, analytics are
anonymous (no identify, no person profiles), and the opt-outs
above are the control surface.

One environment caveat (verified in Phase 3): some client
blockers also kill the SDK's web-vitals extension script by
filename (`web-vitals.js`); the tunnel serves it correctly
(HTTP 200), but blocked browsers simply lose vitals metrics —
nothing else is affected. The fetch shim cannot cover
script-tag loads.

Starter dashboard queries (create insights from these in the
HogQL editor; filter `properties.environment = 'production'`):

- Pageviews by route: `SELECT properties.route_template, count()
  FROM events WHERE event = '$pageview' GROUP BY 1 ORDER BY 2 DESC`
- Onboarding funnel: counts of `onboarding_started`,
  `onboarding_step_completed` by `chapter`,
  `onboarding_completed`, `onboarding_skipped`.
- Calendar actions: `calendar_quick_action_used` by `action`;
  reschedule/resize completions by `via`.
- Search health: `patient_search_performed` by `result_bucket`.

## Phase 4 — dashboards, insights, cohorts (assessed: none)

Five dashboards created 2026-12-15 via the `hog` CLI
(typed trends queries verified before saving; every tile
re-run clean via `dashboard-insights-run`). All insights use
`-30d` default range and, for product events, an
`environment = production` filter. Counts are always visible
alongside any breakdown — at single-clinic scale, percentages
without denominators mislead.

- **Production Health** (dashboard 2511165): errors over time by
  source; errors by release; critical workflow failures
  (appointments/files/google/auth sources); errors by normalized
  route; Edge errors by function (Google Calendar share =
  integration health). Exception tiles are deliberately NOT
  environment-filtered (Edge events carry no environment
  property; synthetic test errors from 2026-12-15 are included
  and labeled in the insight description).
- **Product Adoption** (2511168): workspace sessions (distinct
  `$session_id` on $pageview — the honest active-use proxy
  under anonymous identities), pageviews by route class,
  calendar interactions, directory/clinical workflow counts,
  productivity feature counts.
- **Onboarding & Activation** (2511171): stage counts
  (started / step completions / skipped / completed) and
  first-workspace-action breakdown, plus a text tile recording
  the identity caveat: stage counts, not a person funnel.
  Role-based activation is unavailable by design — role is
  never sent (the single super-admin role would identify a
  person).
- **Performance** (2511175): LCP p75 by route and by release,
  INP p75 trend, CLS p75 trend on `$web_vitals` events.
  Tiles populate as real browsers (without vitals-script
  blockers) accumulate data.
- **Support & Feedback** (2511179): support-request and
  help-surface counts, plus a text tile recording what is
  deliberately not instrumented (surveys, free-text feedback,
  resolution states — no privacy-reviewed structured source).

**Cohorts: none created.** PostHog cohorts are person-based;
this project sends no person profiles (`person_profiles:
"never"`, memory-only anonymous ids rotating per session), so
person cohorts ("newly activated users" etc.) would be empty
by construction. Revisit only if a future phase deliberately
introduces identified analytics under a new privacy review.

The pre-existing wizard dashboards/insights (generic templates
from project setup) were left untouched.

## Phase 5 — feature flags, early access & release control

One live flag exists, deliberately boring: a binary kill switch.
Percentage rollouts are **unsafe under the anonymous identity
model** (distinct ids rotate per session; there is no stable
bucketing key and no `identify()` by design since Phase 1), so
rollout here is all-or-nothing until/unless a future privacy
review approves identified analytics. PostHog early-access
enrollment is likewise identity-based and not used.

### Flag registry

| Flag | Status | Owner | Purpose | Default | Rollout | Rollback | Removal |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `guided-discovery-tips` | **live** (id 1237877) | DentalLife maintainers | Instantly hide all contextual tips without a redeploy if they annoy staff or misbehave | ON (100% everyone) | Binary only (see above) | Set rollout to 0% (or disable the flag) in PostHog — takes effect on next flag load; code revert also works | After 2 consecutive releases at 100% with no incidents, remove the gate in ContextualTip and archive the flag in the same change |
| `web-vitals` | defined, not created | DentalLife maintainers | Kill switch for web-vitals capture if metrics ever misbehave | (would default ON, matching current behavior) | Binary only | Create only if needed; pivot capture_performance on the flag at init | Remove with the check after 2 stable releases |
| `onboarding-v2` | defined, not created | DentalLife maintainers | Future onboarding variant experiment | (would default OFF) | **Blocked** on an identified-analytics privacy amendment — percentage/variant assignment is meaningless under rotating anonymous ids | n/a until created | n/a |

Fall-backs are status-quo everywhere: unknown/unloaded/offline
evaluation returns today's behavior (tips on), never a throw and
never a block. The evaluation boundary is
`isTelemetryFlagEnabled(key, fallback)` in
`src/infrastructure/posthog/client.ts`; UI consumers read the
published snapshot via `telemetry-emit.ts`. No flag check may
throw or stall clinical work.

### Hard rules

- A feature flag is **never** the sole control for database
  authorization, patient access, role permissions, clinical data
  visibility, storage authorization, or protected backend
  mutations. Server-side authorization (RLS/RPC/`staff_role()`)
  stays authoritative; flags only show/hide optional frontend
  enhancements.
- No A/B testing of clinically critical interactions to optimize
  engagement. With a handful of staff, variant tests would be
  noise anyway.
- Flags cannot expose unfinished or clinically unsafe
  functionality: unfinished work stays unmerged, not flagged-off
  in production code paths.

### Rollback matrix

- Tips misbehaving → set `guided-discovery-tips` to 0% (no
  redeploy). 
- Vitals misbehaving → flip the (future) `web-vitals` flag; until
  it exists, disable via `VITE_POSTHOG_HOST` derouting is NOT a
  rollback path — redeploy without the config change instead.
- SDK defects, schema violations, authorization or clinical
  behavior → code rollback (previous Pages deployment / EF
  redeploy) regardless of flags.

### Stale-flag cleanup

Review this registry at every release (see
[RELEASE_PROCEDURE.md](RELEASE_PROCEDURE.md)): archive flags
with no evaluations in 90 days, and remove gate code + archive
the flag in the same change once a flag has been fully rolled
out for 2+ releases. One live flag at a time is the norm for
this clinic's scale.

## Phase 6 — surveys, feedback & customer support

Two separate systems, deliberately never mixed:

**Private support inbox (Supabase, canonical).** Authenticated
staff submit from the in-app Help & feedback dialog (sidebar
account menu, mobile More sheet, or the Get help button on error
screens, which preselects the bug category). Rows land in
`public.support_requests` (insert-only RLS for active staff
filing as themselves; no select/update/delete policies for app
clients). The message is free text and lives **only** there —
developer triage happens in the Supabase dashboard (service
role), never through clinic Super Admin permissions, and
support submissions never auto-create GitHub issues. A database
trigger (pg_net) notifies the `support-notify` Edge Function on
insert (developer email via Resend) and on status transitions
(structured `support_status_changed` analytics: category +
to_status enums only). Notification failures never lose a
persisted request; until the owner configures the secrets below,
the trigger no-ops and requests simply accumulate in the table.

Owner setup for notifications (one time):

1. Supabase Vault: add secrets `support_webhook_secret` (random
   string) and `support_notify_url` =
   `https://ivuxbezewdyteqzeizvx.supabase.co/functions/v1/support-notify`.
2. Edge secrets: `SUPPORT_WEBHOOK_SECRET` (same value),
   `RESEND_API_KEY`, `SUPPORT_NOTIFY_EMAIL` (developer inbox),
   optional `SUPPORT_FROM_EMAIL` (verified Resend sender;
   defaults to Resend's onboarding sender).
3. Developer replies by email to the submitter (staff email is
   visible in the dashboard row's linked auth user); status
   updates (`new` → `acknowledged` → `resolved`) are made in the
   dashboard table editor.

Analytics for support carries only enums: the frontend fires
`support_request_submitted` (`source`, `category`) after the
insert succeeds; the Edge Function fires `support_status_changed`
on transitions once the webhook is configured. Messages,
descriptions and identities never leave Supabase/PostHog support
storage respectively.

**PostHog survey (structured, rating-only).** One popover survey
exists: *Onboarding satisfaction* (id
`01a27ad8-fc0f-0000-fda7-e2ad7fac856c`), a single 1–5 rating
question with **no free-text fields**. It is displayed manually
by the app only at tour completion (never auto-shown during
clinical work), at most once per user per device, with a 90-day
seen-survey wait in its conditions. No other surveys exist;
calendar/feature satisfaction surveys are intentionally not
created (single-clinic sample sizes cannot support them and
interruptions around clinical work are a cost, not a benefit).
Survey responses live in PostHog as aggregate ratings only.

Verification notes: the support submit path was exercised
end-to-end in production (synthetic row inserted through the
app, structured `support_request_submitted` analytics landed,
row deleted after). Two defects were found and fixed in
verification: PostgREST needs explicit table GRANTs alongside
RLS policies (now in migration `20261215182905`), and the CSP
`script-src` must allow the tunnel origin for SDK extension
scripts (web-vitals/surveys) to load at all. Web-vitals events
could not be observed in the verification browser (background
tabs produce no paint timings and its content blocker kills
the extension script by filename); the tunnel serves the
extension correctly (HTTP 200) and real visible browsers will
report LCP/CLS/INP normally.

## Phase 7 — logs, tracing, alerts & automated operations

**Logs (browser, native captureLog).** Operational boundaries emit
structured records via `logTelemetry()` (client) or the log emitter
(UI-layer callers). Body is a static operation name; attributes are
allowlisted standard fields only: `service`, `environment`,
`release`, `operation`, `outcome`, and optionally `error_class`
(allowlisted shape), `diagnostic_id`, `duration_bucket` (coarse
buckets, never raw timings), `source`. Console capture is off in
SDK config and project settings; the SDK `beforeSend` scrubs again
at the boundary. Note the SDK enriches log records *after*
`beforeSend` (raw `url.full`, session timestamps, active flags):
`logTelemetry` overrides those keys with safe values — the
normalized route template (never a patient URL) and blanks —
relying on the documented caller-attributes-win rule. Wired boundaries: appointment save + status
transition (success/conflict/stale/failure with duration bucket),
Google invitation retries (sent/busy/stale/failure), file
finalize genuine failures, and unexpected session lifecycle
transitions (expired/blocked only — routine sign-outs are not
logged). Edge Functions still report through the REST adapter
(`$exception` + structured custom events) rather than the Logs
product OTLP pipeline — one ingestion path per runtime, queryable
either way in PostHog. The tunnel accepts `POST /i/v1/logs`: the
SDK logs transport carries the project token as a `?token=`
query param (not in the OTLP body), so the tunnel validates the
body token or the query token — exact match either way.

**Tracing/APM: not adopted.** The browser SDK's performance capture
is vitals-only (Phase 3); network-timing events stay off because
they carry request URLs. No OpenTelemetry spans are emitted from
browser or Edge — at single-clinic scale, structured operation
logs + exception issues answer the questions we actually have
without a tracing framework. Revisit only if multi-service
latency diagnosis becomes a real need.

**Alerts inventory** (inspected before creating; no duplicates):

- Error-tracking GitHub alerts (Phase 2): created / reopened /
  spiking + created scoped to `appointments`, `files`, `google`.
  Delivery verified in Phase 7: a synthetic `source=google`
  failure created GitHub issue #11. (The alert functions'
  `repository` input expects the bare repo name; an
  `owner/repo` value double-prefixes and 404s — all six alerts
  carry the bare name.)
- Insight threshold alerts (Phase 7, daily, owner subscribed):
  Google failures ≥1/day, appointment mutation failures ≥3/day,
  file failures ≥3/day (insights 15540080 / 15540095 / 15540098).
- Log alerts: blocked on the `logs:write` OAuth scope — owner
  runs `hog auth add logs:write`, then creates error-level log
  alerts by operation (e.g. `google.invitation` outcome!=success)
  in Error Tracking → Alerts.

**Digest**: weekly email subscription (id 298438) of the
Production Health dashboard to the owner-nominated inbox; test
delivery completed on creation. No custom background jobs.

**Uptime**: `.github/workflows/uptime.yml` checks the frontend
and tunnel reachability every 30 minutes (best-effort GitHub
cron), opening/updating/closing a single GitHub incident issue.
PostHog telemetry alone cannot prove availability during a total
outage — this remains the external tripwire.

**Workflows evaluation**: PostHog Workflows were assessed for
replacing the support-notify Edge Function and alert glue; the
existing DB-trigger → Edge Function path was kept (single-purpose,
no sensitive data in the trigger path, no loop risk: the webhook
fires once per row change and never re-enters PostHog alerting).

**Triage procedure** (solo developer):

1. Start from the GitHub alert issue or the weekly digest link.
2. Open the issue in PostHog Error Tracking; check `source`,
   `release`, route template, and diagnostic id — match the
   release to the deploy (`git log` on the tag) before theorizing.
3. Correlate with Logs (operation/outcome/duration_bucket) for
   the minutes around first_seen.
4. Fix forward or roll back (Pages previous deployment / EF
   redeploy); mark the PostHog issue resolved only after the fix
   release is live — reopened alerts then watch for regressions.
5. Clinic Super Admins have no role in this loop (developer-only
   PostHog/Supabase access); staff-visible surface stays the
   in-app diagnostic report + support inbox.

## Owner-only remaining steps

- Restart the coding agent once so the `posthog` MCP server loads,
  and approve its OAuth prompt on first connect (project 819325).
- Create the six email alerts in the PostHog UI (see Phase 2
  section) — API creation is platform-blocked.
- Optional: `hog ci setup --scope error_tracking:write` plus org
  admin approval, if source maps should upload from CI instead of
  the local deploy machine.
- Support notifications: add the Vault + Edge secrets listed in
  the Phase 6 section, then send one test request from the app
  to confirm the developer email arrives.
- Log alerts: run `hog auth add logs:write` (browser approval),
  then create error-level log alerts by operation (see Phase 7
  section) if digest + issue alerts prove too noisy or too quiet.
- Optional: refine the Phase 4 dashboards/insight tiles in the
  UI (descriptions are hidden on dashboards; tile layout is on
  the 12-column grid).
