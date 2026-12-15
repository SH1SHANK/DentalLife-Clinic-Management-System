# DentalLife architecture

Feature-first modular monolith. Dependencies point inward; boundaries are
enforced by `scripts/check-arch-boundaries.mjs` (`npm run arch:check`, also
in CI). This document explains how the system fits together and where to
make changes; contracts live in [DATABASE.md](DATABASE.md),
[SECURITY.md](SECURITY.md), and [EDGE_FUNCTIONS.md](EDGE_FUNCTIONS.md).

## System context

DentalLife runs one clinic's daily operations: patient records, visits,
treatments, appointments, clinical files, and the team accounts that use
them. It is deliberately **single-clinic** — there is no tenant key,
account-provisioning pipeline, or multi-practice abstraction anywhere.
Exactly one `super_admin` may exist at a time (partial unique index
`staff_single_owner`); see [ADR-0002](decisions/0002-invitation-first-membership.md)
in spirit and [SECURITY.md](SECURITY.md) for the recovery procedure.

```mermaid
flowchart LR
  Staff["Clinic staff<br/>(browser / PWA)"] --> Pages["Cloudflare Pages<br/>static shell + CSP"]
  Staff --> Auth["Supabase Auth<br/>identity only"]
  Staff -->|Data API reads + RPC writes| PG[("PostgreSQL<br/>public · internal (audit)")]
  Staff --> Edge["Edge Functions<br/>(Deno)"]
  Edge --> PG
  Edge --> R2[("Cloudflare R2<br/>private files")]
  Staff -->|presigned, ≤60s| R2
  Edge -->|one-way invitations| GCal["Google Calendar API"]
  Staff -.->|PostHog payloads via tunnel| Edge
```

Clinical information resides **only** in PostgreSQL (`public` clinical
tables + `internal.audit_logs`); file bytes reside **only** in the private
R2 bucket, referenced by `patient_files` metadata rows. The browser never
caches clinical responses persistently (TanStack in-memory, identity-fenced).

## Layers

| Layer | Path | May import |
| --- | --- | --- |
| Application | `src/app/**`, `src/main.tsx` (root) | app, feature public `index.ts` or feature `pages/*`, shared |
| Features | `src/features/<feature>/**` | own feature internals, other features' `index.ts` only, shared, infrastructure (`api/*` only) |
| Shared | `src/shared/**` | shared only (`ui/primitives` & `ui/composites` may not import `ui/shell`) |
| Infrastructure | `src/infrastructure/**` | infrastructure, shared |

Additional rules: no circular dependencies, no unresolved internal imports,
and direct `@supabase/supabase-js` / `infrastructure` imports are restricted
to `src/infrastructure/**` and `src/features/*/api/**` (prohibited in `app`,
`shared`, `pages`, `components`, `hooks`, and `model`). Application routes
remain lazy per page.

## Ownership and public APIs

| Owner | Contains | Public API (`index.ts`) |
| --- | --- | --- |
| `app` | Provider composition, module-scoped router, auth/capability guards, shell, route error boundaries | Application entry points |
| `auth` | Session, clinic access, credentials, recovery, account setup, `AuthProvider`, capability model | Provider, typed `useAuth`, guard views, credential changes, capability types |
| `patients` | `api/{patient-search,patient-search-engine,patients}`, demographic/form model, workflow hooks, form sections, command palette | Pages (imported by app), `searchPatients`, `PatientCommandPalette`, lifecycle API + types |
| `appointments` | `api/appointments`, `components/{AppointmentDialog,CalendarViews}`, `pages/CalendarPage` | Appointment adapter wrapper + types |
| `clinical-records` | `api/visits` (visit reads, `complete_appointment_with_visit`, `amend_visit`, revision history) | Visit/amendment API + types |
| `treatments` | `api/treatments`, `model/{treatment-types,treatment-draft}`, `hooks/useTreatmentDraft`, `components/TreatmentDoneSection` | Treatment reads, draft controller, `TreatmentDoneSection`, vocabulary |
| `patient-files` | `api/patient-files`, file/staging/preview model, staged-file and signed-URL hooks, rows/preview components | `PhotosDocumentsSection`, staged-file controller, file API |
| `dashboard` | Appointment and patient summaries via RLS-filtered queries | Lazy route page |
| `team` | Staff directory, access requests, invitations, role changes | `submitAccessRequest` + lazy route page |
| `onboarding` | First-run tour (`/welcome`), eligibility gate, fictional demo data, guided-discovery host surfaces | `OnboardingPage`, `OnboardingGate`, marker state API |
| `profile` | Staff profile, preferences, private avatar, passkeys, **Clinic Administration tab** (clinic settings + Google status) | Lazy route page |
| `settings` | API/hooks only (no page): `clinic_settings` reads/writes + Google status helpers, hosted by Profile › Administration | Settings API + types |
| `public` | Marketing/legal pages (`/`, `/privacy`, `/terms`) | Route pages |
| `shared` | `ui/primitives`, `ui/composites`, `ui/shell`, `lib`, `styles`, `config` | Entire shared surface (imports no features) |
| `infrastructure` | Typed Supabase client, generated DB types, Edge invocation helper | Infrastructure + feature APIs |

## Authentication and routing

`App.tsx` composes providers (MotionConfig, error boundary, `AuthProvider`,
QueryProvider) and the module-scoped router. Guards read `useAuth()` when a
route renders, so role/session changes preserve router history. Public
routes: `/`, `/privacy`, `/terms`, `/invite/accept`. Everything else sits
behind `RequireAuthentication` + per-route capability guards; `/settings`
redirects into Profile › Administration, and `/request-access` is a
guard-rendered pseudo-route rather than a router entry. `/welcome`
(lazy, outside the app shell) is the first-run onboarding tour; the
onboarding gate renders inside `RequireAuthentication`'s ready branch
and may redirect eligible users from landing surfaces
(`/today`, `/patients`, `/calendar`, `/overview`) to `/welcome` —
see [onboarding](features/onboarding.md) for eligibility. Deep links
never redirect.

`AuthProvider` resolves identity with `current_staff_access()`. Only an
active `staff` record grants workspace access; JWT metadata can never
grant a role. Query keys embed identity, and switching users clears the
in-memory cache (see [state management](#state-management)).

Capability checks in the frontend (`features/auth/model/capabilities.ts`)
are presentation-only. PostgreSQL RLS, column grants, and RPC checks
enforce authorization independently. Edge Functions verify the caller
(JWT + confirmed email + active staff row under caller RLS) before using
server credentials; `clinic-invitations` instead forwards the caller JWT
so SQL role checks apply. The full model — including the identity ≠
membership distinction and break-glass recovery — is in
[SECURITY.md](SECURITY.md).

## Data flow (representative)

Saving a patient with treatments:

```mermaid
sequenceDiagram
  participant UI as Patient form
  participant API as patients/api
  participant RPC as save_patient_tx
  participant DB as PostgreSQL
  UI->>API: validated payload + operation id
  API->>RPC: save_patient_tx(..., expected revision)
  RPC->>DB: lock row, check revision, write patient + treatments, audit
  DB-->>API: saved record (or revision conflict + current row)
  API-->>UI: invalidate record/list queries
```

Files follow a split path: metadata commits through `save_patient_tx`;
bytes upload separately via presigned staging URLs and are promoted
server-side after verification (see [clinical files](features/clinical-files.md)).

## State management

- **Server state** — TanStack Query only. Keys embed the query identity
  (`src/shared/lib/query-identity.ts`); caches clear on identity change.
  Patients directory and palette use bounded, identity-keyed queries.
- **Auth state** — `AuthProvider` single owner: session events, storage
  fence across tabs, stale-token re-resolution, deactivation handling.
- **UI state** — feature-local `useState`, URL state (drawer tabs, query
  params), and workspace preferences. Workspace preferences are a
  single **device-local** store (`localStorage`,
  `dentallife:workspace-prefs` in `src/shared/lib/preferences.ts`) —
  not DB-backed and not synced across devices; status colours never
  follow the user accent. (Corrected 2026-12-15: this previously
  claimed a DB-backed store.) Calendar drag state is likewise
  component-local to the TimeGrid (pointer lifecycle, ghost preview,
  announcements); only the pure snap/validation helpers in
  `calendar-drag.ts` are shared, and a committed drop goes through the
  normal appointment save path — there is no drag store.
- **Form state** — React Hook Form + Zod schemas in feature `model/`
  layers; server re-validates everything that matters.

## Tokens and shell styles

- `src/shared/styles/index.css` — design tokens, base layer, patient-form scope.
- `src/shared/styles/shell.css` — `--shell-*` layout tokens consumed via `.app-shell*` classes.
- Ownership rule: token changes belong to shared styles; features must not
  redefine global tokens. The patient-form register (larger text, 44px
  controls) stays scoped under `.patient-form-scope` in the same blue —
  accessibility sizing without a separate colour system.

## Shell hooks

`useShellHeader` / `usePatientSearch` and the header context live in
`src/shared/ui/shell/shell-header-context.tsx`, re-exported from
`src/shared/ui/shell`. Feature pages import them from `@/shared/ui/shell`;
only `src/app/layout/ShellLayout.tsx` renders the provider.

## Adding a feature

1. Create `src/features/<name>/{api,components,pages,model}` only for the
   directories you need.
2. Export the deliberate public surface from `src/features/<name>/index.ts`;
   keep other files private.
3. Import other features only through their `index.ts`.
4. Add `*.test.ts(x)` beside the unit under test; keep cross-feature
   integration and Playwright tests centralized in `tests/`.
5. Run `npm run verify` and `npm run arch:check`.

See [adding a feature](development/adding-a-feature.md) for the full recipe.

## Enforcement

```bash
npm run arch:check   # boundaries + cycles + unresolved imports
npm run verify       # lint, arch, typecheck, tests, build, audit (the CI gate)
node scripts/check-backend-arch.mjs   # Edge-side rules (also in CI)
```

The frontend checker is regression-tested in
`tests/integration/architecture.test.ts`. Test isolation is enforced
separately by `tests/guard/test-environment.ts`, which refuses any
non-loopback Supabase endpoint before a test runs — see
[the security model](SECURITY.md#test-environment-isolation).

## Single-clinic backend

- Data API for ordinary reads; `internal` stays outside PostgREST.
  [Database contracts](DATABASE.md) describe the transactions.
- `save_patient_tx` commits patient data and treatments together. A
  stable operation ID handles retries; a revision conflict returns the
  current record for three-way comparison. Uploads start separately
  after the patient exists.
- PostgreSQL owns the schedule, including non-overlap constraints and
  clinic-hours enforcement. Google failures change
  [invitation status](GOOGLE_CALENDAR.md), not the booking.
- [Edge Functions](EDGE_FUNCTIONS.md) handle invitation operations,
  access requests, Google Calendar invitations/status, private R2
  file operations, support notifications, and the PostHog tunnel (`posthog-tunnel`:
  browser payloads are forwarded to PostHog ingestion from the
  Edge, token-validated and origin-locked, rather than the browser
  contacting `us.i.posthog.com` directly — see
  [SECURITY.md](SECURITY.md#observability-existing-infrastructure-only)).
  The browser never receives server credentials. No
  polling, queues, or worker telemetry.
- The service worker caches only the static shell. Clinical responses
  and signed links must not enter persistent browser caches.

Historical phase reports live in [`archive/`](archive/). Current
production state and open items live in
[RELEASE_PROCEDURE.md](RELEASE_PROCEDURE.md) and
[PRODUCTION_READINESS.md](PRODUCTION_READINESS.md).
