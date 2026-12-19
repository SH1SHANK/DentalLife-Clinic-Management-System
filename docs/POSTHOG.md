# PostHog integration — operations record

> **Superseded-banner (Phase 9):** the phase sections below are
> historical narratives recording state at their time; several
> describe a pre-launch world (e.g. "no SDK installed" in Phase 0).
> For current facts, trust the **Phase 8** and **Phase 9** sections,
> the code, and live project read-backs (project 819325).

Status: **live since Phase 1** (`posthog-js` lazy-loaded via the
Supabase-origin tunnel; see Phase 8 for the consolidated current
state and Phase 9 for operational intelligence).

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
| `onboarding_chapter_entered` | frontend (interactive tour v1.9.0) | `chapter` enum | activation |
| `onboarding_step_completed` | frontend | `step` 0–8, `chapter` enum (legacy + interactive ids; step semantics changed at v1.9.0 — prefer chapter grouping) | activation |
| `onboarding_guided_action_completed` | frontend (v1.9.0) | `chapter`, `action` enum | activation |
| `onboarding_skipped` | frontend | `at_step` 0–9 | activation |
| `onboarding_exited` | frontend (v1.9.0) | `chapter`, `reason` (skip/not_now/exit) | activation |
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
| `guided-discovery-tips` | **archived v1.7.0** (id 1237877) | DentalLife maintainers | Instantly hide all contextual tips without a redeploy if they annoy staff or misbehave | ON (100% everyone) | Binary only (see above) | n/a — feature removed | **Done v1.7.0:** Good to Know removed completely (code first, deployed, then flag archived; read-back `ARCHIVED`, live-flag count 0). No live flags remain. |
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

- Tips misbehaving → n/a since v1.7.0 (Good to Know removed
  entirely; the flag is archived).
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
staff submit from the single unified in-app feedback dialog
(sidebar "Got feedback?", mobile More sheet, or the Get help
button on error screens, which preselects the bug category). Rows land in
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

## Phase 8 — advanced capabilities, privacy hardening & final release

Consolidated verification against project **819325 "Default
project"** (US, `app_urls` = production origin, timezone UTC),
repository `main` at release `f1832f3`+, and the live deployment.
Capability availability was inventoried via the CLI (list calls), not
assumed: warehouse schemas 0, batch exports 0, experiments 0, early
access features 0.

### Capability matrix

| Capability | Status | Rationale |
| --- | --- | --- |
| Product analytics (events) | **Enabled** | Registry-sanitized manual events; 5 dashboards |
| Error tracking | **Enabled (primary)** | Manual sanitized capture; Sentry retired Phase 2 |
| Logs | **Enabled** | Browser `captureLog` (Phase 7); EF via REST adapter |
| APM / tracing | Not adopted | Vitals-only performance capture; no spans at this scale |
| Web analytics | Via manual pageviews | No autocapture; normalized route templates only |
| Feature flags | **Not used** | No live flags (`guided-discovery-tips` archived v1.7.0 with the Good to Know removal); percentage rollouts would be unsafe under rotating anonymous identity if ever reintroduced |
| Experiments | Not used | No reliable bucketing identity; would be underpowered |
| Early access | Not used | No use case (no public beta surface) |
| Surveys | **Enabled** | One rating-only survey, manual one-time display |
| Session replay / heatmaps | **Disabled** | Project opt-outs + SDK `disable_session_recording`; never without owner approval |
| Data Warehouse | **Not connected** | Would need separate explicit approval + minimization review; clinical DB stays out |
| Batch exports | Not configured | No destination need; exports would widen data surface |
| CDP functions / destinations | Built-in alert functions only | GitHub error-tracking alerts; no custom destinations |
| Workflows | Not adopted | Evaluated Phase 7; DB-trigger → Edge path retained (no loop risk, no sensitive payloads) |
| Customer analytics | Not enabled | Requires identified persons — incompatible with the anonymous model |
| AI analytics (in-product) | Not used | Project flag `is_ai_data_processing_approved=true` is the org default; we enable no in-product AI feature |
| MCP / CLI | **Enabled (dev-side)** | `hog` 1.3.1 OAuth in OS keychain; MCP registered at user level; nothing credential-bearing in the repo |
| LLM observability | Not enabled | No LLM feature exists in DentalLife |

### Hardening checklist (verified Phase 8)

1. **SDK config** — audited `client.ts`: lazy single-flight init,
   `autocapture/capture_pageview/capture_exceptions` off,
   `capture_pageleave` on, performance = vitals only
   (LCP/INP/CLS, no attribution, no network timing),
   `person_profiles: "never"`, `persistence: "memory"`,
   `disable_session_recording: true`, console-log capture pinned
   off, `before_send` strips URL/referrer/`$raw_user_agent` and
   normalizes pathnames.
2. **Project settings** — read back live: `anonymize_ips=true`,
   `autocapture_opt_out=true`, session recording / heatmaps /
   console capture / performance timing / dead clicks all opt-out.
   `autocapture_web_vitals_opt_in=true` matches the deliberate
   client-side vitals config (metrics allowlisted there).
3. **Identity isolation** — memory-only persistence (live check:
   zero PostHog keys in local/session storage), identity reset on
   sign-out/block/account switch, `identify()` never called.
   `$device_id` on events equals the rotating `distinct_id`
   (verified by query) — no cross-session device linker.
4. **Consent signals** — DNT/GPC disables telemetry entirely in
   code; no persistent identifiers are stored, so no consent
   banner surface exists. Clinic approval posture is the
   owner-approved Phases 0–6 model documented above.
5. **Event allowlists** — typed registry + sanitizer drops any
   non-approved property (unit-tested); live property audit
   confirms only allowlisted custom keys.
6. **Error sanitization** — sanitized error copies (message
   scrubbed, URLs collapsed, stack origins stripped, `cause`
   never attached); shared scrubber for browser and Edge.
7. **Backend log sanitization** — Edge structured logs redact
   credential/clinical fields (unit-tested); tunnel validates
   token/path/size and logs nothing about payloads.
8. **Source maps** — processed at deploy (`hog error-tracking
   process --delete-after`), never deployed; release = short git
   SHA stamped into the bundle.
9. **API key scopes** — the only credential is the owner's
   personal OAuth grant (OS keychain, never in repo). Its scopes
   are broad by CLI/MCP design; there is no shared service key to
   leak. The browser project token is public by design and
   tunnel-validated.
10. **MCP permissions** — registered in the user-level OpenCode
    config only; inherits the same keychain OAuth. No MCP
    credential exists in the repository.
11. **CI credentials** — CI runs tests/deno checks with no PostHog
    credentials; the uptime workflow uses only `GITHUB_TOKEN`;
    source-map upload happens operator-side at deploy time.
12. **CSP** — `connect-src` allows only Supabase/R2 origins
    (PostHog is reachable solely via the tunnel); `script-src`
    adds the Supabase origin for SDK extension scripts.
13. **Retention** — plan default 12 months (`events-retention-get`
    verified; first cleanup 2027-01-03). No custom period set.
14. **Deletion/access** — single-developer project access;
    deletion via PostHog UI/API per project procedures; retention
    purges automatically. A test-account filter cohort exists but
    excludes nothing clinical.
15. **Alert routing** — GitHub issues (delivery verified), insight
    threshold alerts + weekly digest to the owner inbox. No
    Telegram destination exists natively and none was built.
16. **Usage/billing** — `billing-usage-get` empty; 30-day volume
    was 38 events (verification traffic only). No ingestion caps
    configured; the digest is the monitoring surface.
17. **SDK failure/offline** — every capture path is try/catch
    swallowed; pre-ready queue is capped (50) and memory-only;
    SDK chunk is excluded from the PWA precache, so offline shell
    behaviour is unaffected by telemetry.
18. **Flag defaults** — unknown/unavailable flags fall back to
    status-quo behaviour in code (`false`); the one live flag is
    binary by design.
19. **Dependency cleanup** — `posthog-js` is the only telemetry
    dependency. Sentry remnants are historical changelog/docs
    mentions only (grep-verified).
20. **Documentation** — this file is the operations record;
    README/ARCHITECTURE/EDGE_FUNCTIONS/incident-response cross-link
    it and were corrected for the six-function Edge set.

### Privacy verification evidence (Phase 8, live)

- **Property audit** (30-day sample): custom keys are exactly the
  allowlisted set (`source`, `environment`, `release`,
  `route_template`, `route_class`, `device_category`, `category`,
  …); `$pathname` carries templates only (`/patients/:id`).
- **`$geoip_*` enrichment**: server-side geo fields (country →
  city/postal, approximate coordinates) are added upstream on
  every event. Raw IPs are anonymized (`anonymize_ips=true`).
  A client `property_denylist` experiment (release `f1832f3`)
  confirmed the denylist cannot remove server enrichment, so it
  was reverted rather than kept as dead config. The enrichment
  describes the staff member's connection geography, never
  patient data; accepted residual until PostHog offers a toggle.
- **Storage**: zero PostHog keys in local/session storage on the
  production origin (live browser check).
- **Logs**: enrichment overrides verified live in Phase 7
  (`url.full` = route template; timestamps/flags blanked).

### Performance / dependency impact

- `posthog-js` loads lazily: wrapper chunk ≈13.7 KB, SDK chunk
  ≈348.8 KB, both excluded from the service-worker precache
  (62 entries, 2584 KiB of the 3072 KiB budget).
- No clinical workflow depends on telemetry: failures are
  swallowed, flags fail to status quo, and the tunnel is bypassed
  harmlessly if PostHog is unreachable.
- Phase 8 dependency changes: none (denylist experiment reverted).

### Inventories

- **Dashboards**: Production Health 2511165, Product Adoption
  2511168, Onboarding & Activation 2511171, Performance 2511175,
  Support & Feedback 2511179.
- **Alerts**: 6 GitHub error-tracking alerts (created/reopened/
  spiking + source-scoped); 3 insight threshold alerts
  (Google ≥1/day, appointments ≥3/day, files ≥3/day); weekly
  digest subscription 298438.
- **Survey**: onboarding rating survey
  `01a27ad8-fc0f-0000-fda7-e2ad7fac856c` (manual, once per user).
- **Flags**: none live. `guided-discovery-tips` (id 1237877)
  archived in v1.7.0 after the Good to Know code removal shipped.
- **Logs**: operations `appointment.save`,
  `appointment.status_transition`, `google.invitation`,
  `file.finalize`, `auth.session`, `support.notify` (Edge event).

### Outstanding external approvals / limitations

- Log alerts by operation: owner runs `hog auth add logs:write`.
- Support email delivery: Vault/Edge secrets (Phase 6 section).
- Email alert destinations: PostHog UI creation (Phase 2 section).
- `$geoip_*` server enrichment: upstream limitation, documented
  above; revisit if a project toggle appears.
- Authenticated-flow events are code-verified; first real clinic
  traffic completes live confirmation.

## Phase 9 — operational intelligence & continuous improvement

Multi-agent audit (Platform, Analytics, Observability, Privacy,
Release/Quality) against the live project, then minimal fixes.
Headline: **every event ever ingested is verification traffic from
2026-12-15** (38 events, 6 log rows, 0 `$web_vitals`) — the system is
instrumented and configured correctly, but almost everything below is
*configured awaiting real clinic data*, not yet proven by usage. No
metric below should be read as a person rate: identity is anonymous
and rotates per session (`person_profiles: "never"`, memory
persistence), so the honest unit is the **session**, and small
cohorts must show absolute counts (percentages only with n/N, and
suppressed when the denominator is < 20).

### Baseline classification (live read-back)

- **Operational**: Production Health dashboard + `$exception`
  insights (9 events); digest subscription 298438 (creation-test
  delivery completed; first *scheduled* delivery not yet observed
  at Phase 9 verification); retention (plan default 12 mo, cleanup
  2027-01-03);
  privacy opt-outs (replay/heatmaps/console/perf-timing/dead-clicks
  off at both layers; `anonymize_ips=true`).
- **Configured but awaiting data**: Product Adoption, Onboarding &
  Activation, Performance (0 `$web_vitals` ever — background-tab/
  blocker environment, not a code defect), survey (0 shown), all
  custom-event insights (0 firings of calendar/clinical/onboarding
  auth events in verification traffic).
- **Partially operational**: Support & Feedback (1 synthetic
  submission); insight threshold alerts (state read "Firing" at
  value 0 on creation — initial-state artifact; delivery on first
  real breach still to be evidenced); GitHub alert functions
  (generic created verified in Phase 7; scoped functions had no
  post-fix delivery sample).
- **Redundant (removed in Phase 9)**: starter dashboard 2509449 and
  wizard dashboard 2509464 with 14 insights referencing never-emitted
  events (`user_signed_in`, `patient_registered`, `$autocapture`, …)
  and impossible person metrics (DAU/WAU/retention on rotating ids).
- **Intentionally disabled / not applicable**: experiments, early
  access, warehouse (0 schemas), batch exports (0), workflows (0),
  customer analytics, APM/tracing, LLM observability — unchanged
  from Phase 8.

### Governed metrics (definitions; catalog proposals pending)

Registered definitions live in `docs/POSTHOG.md` (this section) and,
where created, as *proposed* data-catalog metrics (never canonical
until a human approves). Four proposals were created in Phase 9
(google/appointment/file/edge failures per day, sourced from their
threshold insights) — they remain unapproved proposals. Denominators
are sessions unless stated.

| Metric | Definition | Denominator / notes | Status |
| --- | --- | --- | --- |
| Active workspace sessions | distinct `$session_id` with ≥1 workspace `$pageview` per day/week | absolute only (person DAU/WAU cannot exist by design) | Ready (insight 15536852 family), awaiting data |
| Meaningful workspace activity | sessions with ≥1 registry event beyond preference/view-change alone | active sessions (also absolute) | Query-ready |
| Calendar adoption | counts + per-session rates by `action`/`via`/`view` | active sessions | Ready; per-series breakdowns deferred (schema allows query-level breakdowns only — see fixes note) |
| Command-palette adoption | `command_palette_used` opens by `trigger` | active sessions | Ready (opened ≠ used successfully) |
| File management | `file_upload_completed` with `outcome=completed` only, by `input_source` | active sessions | Fixed Phase 9 (was counting failures as uploads) |
| Onboarding completion | completions ÷ (completions + skips) — **count ratio, not person rate**; drop-off by `chapter`; skip by `at_step` | completions+skips | Ready with caveat (started re-fires on resume) |
| First meaningful action | distribution by `action` (book/reschedule/visit/palette) | absolute only | Ready (palette/visit parity fixed Phase 9) |
| Time-to-first-action | **Not computable** across identities by design | proxy requires a coarse `elapsed_bucket` prop — deferred, not fabricated | Blocked |
| Exception rate | `$exception` ÷ active sessions; affected sessions = share with ≥1 | active sessions | Unblocked Phase 9 (env/release now attached to browser exceptions) |
| Critical-operation failure rate | log outcomes `failure ÷ attempts` for `appointment.save` + `appointment.status_transition` | attempts (retries counted, labeled) | Logs widget added to Production Health Phase 9; chart-style logs insight unavailable (InsightVizNode kinds exclude logs) — outcome counts query-ready via HogQL/logs views |
| Google sync failures | `google.invitation` failure outcomes + edge `google-calendar` exceptions, absolute | no rate (retry subset is pre-failed) | Source attribution fixed Phase 9 |
| File failures | `outcome=failed ÷ (completed+failed)` | genuine network/server failures only (validation/cancel silent by design) | Ready, labeled subset |
| Uncertain/stale outcomes | `stale` (appointments) + `patient.save/uncertain` log absolutes | absolute only | Patient path instrumented Phase 9 |
| LCP/INP/CLS | p75 by `release` | — | Awaiting data (0 events ever) |
| Support volume/categories | `support_request_submitted` by `source`+`category`+optional `rating_bucket` 1–5 from the sidebar feedback modal (access requests carry no category — report separately) | absolute | Ready; unresolved/resolution-time computed in Supabase, not PostHog (no correlation key). Sidebar "Got feedback?" (v1.8.0) writes the same private inbox with a satisfaction rating; submitters see their own recent requests + statuses in that modal. |
| Survey satisfaction | rating distribution + response rate from survey stats | shown | 0 responses — awaiting data |

### Tracking-coverage fixes applied (Phase 9)

Code: browser exceptions now attach `environment`/`release`/
`route_template`/`device_category`; Google retry failures map to
`source=google` (was misattributed to appointments, blinding the
Google alert); initial-booking invitation failures log
`google.invitation/invitation_failed`; unknown Google statuses
bucket to `other_failure`; `/welcome` fires a route-view pageview;
`palette`/`visit` first-action parity; `patient.save/uncertain`
log; scrubber now redacts UUIDs/JWTs/bearers (browser + Edge
parity) and `before_send` scrubs `$exception_values`/`list`/stack
and drops `$pageview` enrichment (`title`, device model,
prev-pathname, referring domains); survey marker is a constant
device key set only after confirmed display; tunnel GET prefixes
boundary-checked with dot-segments rejected and headers
allowlisted. PostHog: file-upload insight filters
`outcome=completed` (was counting failures as uploads); support
insight renamed honestly + breakdown by `source` added (calendar/
directory/onboarding per-series breakdowns were rejected by the
query schema — query-level only, would pollute multi-series
insights — so they remain documented query-ready recommendations);
redundant wizard dashboards 2509449/2509464 and their 14 insights
deleted; a warn/error logs widget added to Production Health
(chart-style logs insights are not constructible via InsightVizNode
kinds); Edge-failures insight + ≥3/day alert added; the three
source-scoped GitHub created alerts disabled (double-notification
dedup — verified live with one synthetic issue); six synthetic
verification issues plus the Phase 9 synthetic resolved.

### Release monitoring procedure (per release)

1. After deploy, open Production Health: **Errors by release** —
   confirm the new release bucket appears and the null bucket does
   not grow (null = unstamped Edge/browser exceptions).
2. Check for **new issues since deploy** (Error Tracking, first-seen
   after deploy time) and reopened issues; correlate with the
   release diff before theorizing.
3. Compare **error volume + affected sessions** new-release vs
   previous-release window (same metric definitions, absolute
   counts first at this scale).
4. Performance tiles by release stay empty until real browsers
   report vitals — empty is expected, not a regression signal.
5. Watch **support submissions** in the 48h after release
   (Supabase table + `support_request_submitted`).
6. Record the outcome in the GitHub release notes (new issues?
   regressions? none observed?) — one line is enough.

### Alerts & notification posture (after Phase 9 dedup)

- GitHub: generic created/reopened/spiking remain; the three
  source-scoped created alerts were **disabled** (a scoped failure
  matched both generic and scoped functions → guaranteed double
  GitHub issues). Per-source volume is covered by insight alerts.
- **Post-transfer (resolved 2026-12-17):** a dentallife-org GitHub
  integration (543103) replaced the stale SH1SHANK installation
  (541955, still present but unreferenced — remove via UI when
  convenient). All six alert functions now carry
  `github_installation=543103`, `repository=clinic-management-system`
  (bare name; enabled states preserved). Verified end-to-end with
  one synthetic Google failure → GitHub issue #17 in
  `dentallife/clinic-management-system` (closed after verification).
- Insight thresholds (daily, owner inbox): google ≥1, appointments
  ≥3, files ≥3, edge ≥3 (added Phase 9). First-breach delivery is
  evidenced by the synthetic verification in the Phase 9 handoff.
- Log alerts: still blocked on the `logs:write` OAuth scope (owner
  step). Recommended set when created — error-level only:
  `appointment.save/failure`, `appointment.status_transition/failure`,
  `google.invitation/failure`, `auth.session/blocked`,
  `file.finalize/failed` (≥3/day). Warn outcomes
  (conflict/stale/busy/expired) must never alert.
- Weekly digest (subscription 298438) remains the routine summary;
  urgent signals ride the instant alerts above. No Workflows-based
  glue was added (Phase 7 evaluation stands; no loop risk).
- Email error-tracking alerts (Phase 2 todo) are **closed as
  superseded**: GitHub + insight emails + digest already notify;
  six more email alerts would triple-notify.

### Feedback loop (support → fix → verify)

1. Detect via alerts/digest/support inbox (`support_requests` in
   Supabase is the system of record; analytics sees enums only).
2. Investigate in PostHog (issue → release/source/route/diagnostic
   id → logs around first-seen).
3. Decide: sanitized GitHub issue (no clinical content, no raw
   payloads) only when engineering action is required — never
   auto-created from survey/support free text.
4. Fix forward through the normal branch/release procedure.
5. Verify the metric/issue in PostHog, then update the support
   request status in Supabase.
Known limitation: submitters cannot yet see request status in-app
(the select-own RLS exists; no UI reads it) — confirmation copy
promises email follow-up. Tracked as a future small UI addition,
not silently claimed as done.

### Feature-flag lifecycle

`guided-discovery-tips` (1237877) was retired in **v1.7.0** with the
complete Good to Know removal: code first (deployed), flag archived
after, read back `ARCHIVED` with live-flag count 0. No flags are
live; any future flag needs a lifecycle note here before creation.

### Privacy & cost disposition (Phase 9 review)

- No patient identifiers, emails, search terms, or clinical values
  found in sampled payloads (keys + shapes audited; values not
  inspected beyond enums).
- Pre-hardening records (1 dev event with raw URL/referrer keys,
  4 log rows with raw `url.full` + timestamps, all benign values):
  no event/log deletion capability exists in the checked API/CLI
  surface, so they expire with retention (first cleanup
  2027-01-03); values were shape-verified benign (no query
  strings, no identifier segments).
- `$geoip_*` enrichment precision corrected: server-side fields
  include **4-decimal-place coordinates** (~11 m), city and postal
  code on every event; raw IP anonymized. No client-side removal
  exists (Phase 8 experiment). Accepted residual; revisit if
  PostHog adds a toggle or if retention is shortened.
- Web-vitals policy reconciled: vitals-only capture (LCP/INP/CLS,
  no attribution, no network timing) is the approved Phase 3
  design; AGENTS.md + project opt-in now say so consistently.
  Broader performance capture remains opted out.
- `is_ai_data_processing_approved` reads **true** at project level
  (org default) and the field is absent from the CLI
  project-settings schema, so it cannot be flipped agent-side:
  **owner UI step** to set false. Meanwhile no in-product AI
  feature is used or enabled by us, and no person/clinical data
  classes exist in PostHog to process.
- `hog` OAuth breadth (~64 scopes incl. unused writes) flagged
  HIGH: remedy is owner re-authentication with narrower scopes —
  an owner step, not agent-actionable. Credentials remain
  keychain-only; CI carries none (secret guard now also covers
  PostHog/Supabase key shapes).
- Usage/billing: free plan, usage API empty, no paid features
  enabled, no limits raised. Retention stays plan-default 12 mo
  (owner may shorten to 3 mo if preferred — decision recorded,
  not changed unilaterally).

### Maintenance cadence

- **Weekly**: read the digest; resolve new actionable issues.
- **Per release**: run the release-monitoring procedure above.
- **Monthly**: check billing-usage + retention; sweep synthetic/
  test issues; confirm digest delivery landed.
- **Per flag**: none live since v1.7.0; no new flag without a
  lifecycle note here.

### v1.7.0 follow-up (passkey adoption telemetry)

Nine passkey events added to the registry (prompt shown/dismissed,
registration started/completed/cancelled/failed, sign-in completed
by mediation, management opened, passkey removed — enum/bucket
props only, never credential data). Insights created:
`Passkey adoption stages` (15546218) and `Passkey sign-ins by
mediation` (15546221) — saved but not yet attached as dashboard
tiles (the CLI exposes no insight-tile creation; attach via UI when
next in the project). Onboarding chapter-grouped series gain the
eligible-only `passkey` chapter automatically; step-numbered
series must be read with the variant caveat (step 5 = passkey scene
for eligible users only).

### v1.9.0 follow-up (interactive onboarding reconciliation)

Dashboard `Onboarding & Activation` (2511171) annotated at
`2026-12-17T00:00:00Z` (annotation `695339`) and text tile `17590691`
updated to document the v1.9.0 cutover: `onboarding_chapter_entered`,
`onboarding_guided_action_completed`, and `onboarding_exited` added,
`first_run` vs `replay` distinguished on `onboarding_started`, and
chapter-grouped reporting preferred across the numeric step boundary.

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
