# DentalLife

DentalLife is the internal clinical workspace for a single dental
practice. It runs patient records, visits and treatments, the
appointment calendar, clinical files, and team access in one
authenticated application — designed so the administrative side of care
stays quiet and the clinical side stays organised. It is deliberately
**single-clinic**: there is no tenant key, multi-practice abstraction,
or self-service signup that grants access.

This README is the definitive entry point. For depth, follow the
[documentation index](docs/README.md); every claim here is backed by
the linked guide.

**Current release:** `v1.7.0`, tagged on the exact deployed commit
(see [CHANGELOG.md](CHANGELOG.md) for the v1.1.0-era history and
GitHub releases for later versions). Previous releases: `v1.6.1`,
`v1.6.0`, `v1.5.0`.

## Shipped capabilities

Everything below is implemented and in the codebase; planned or
deferred items are listed as such in the guides, not here.

- **Patients** — directory, registration, and a longitudinal record
  (visits, treatments, files) per patient. See
  [patients](docs/features/patients.md).
- **Clinical records** — transactional visit charting with append-only
  amendments; treatments and their sessions stay attached to the visits
  that produced them; New Visit can stage and attach clinical files.
  See [visits & treatments](docs/features/visits-treatments.md).
- **Appointments & interactive calendar** — PostgreSQL-owned scheduling
  with overlap and clinic-hours enforcement; day/week drag to
  reschedule, drag edges to resize, drag across empty slots to
  create-select a booking (snapped, validated, Escape-cancellable, with
  a confirm-and-notify step before an emailable appointment moves);
  hover actions and context menus; optional one-way Google Calendar
  invitations (never the source of truth). Month-view pill dragging is
  deferred. See [appointments](docs/features/appointments.md).
- **Clinical files** — photos, scans, and PDFs from camera, gallery,
  picker, or drop; processed locally (downscale, EXIF strip, local
  thumbnails), uploaded with SHA-256 checksums to private Cloudflare
  R2 storage, authorized per-request with short-lived presigned links;
  an hourly sweep clears abandoned upload reservations. See
  [clinical files](docs/features/clinical-files.md).
- **Onboarding** — a six-chapter first-run tour at `/welcome` for
  eligible new members (just-accepted invitees and members joining
  on/after 2026-12-15), rehearsed entirely on fictional demo data,
  with role-aware content, live personalization, replay from Profile,
  and an optional passkey scene for eligible users. See
  [onboarding](docs/features/onboarding.md).
- **Team & access** — invitation-only membership (manual link sharing,
  no email provider), password-free access requests, role
  administration. See [team & access](docs/features/team-and-access.md).
- **Search** — an intent-routed, typo-tolerant palette and directory
  search that never fuzzy-matches identifiers. See
  [search](docs/features/search.md).
- **Settings, profile & PWA** — device-local workspace preferences
  (theme, accent, landing page, density, calendar defaults), passkeys,
  clinic administration, and an installable offline-capable static
  shell (no clinical data cached) with prompt-based updates. See
  [settings & PWA](docs/features/settings-pwa.md).
- **Observability** — PostHog error capture, structured operational
  logs, alerting, a weekly digest, and an uptime tripwire (frontend
  + tunnel reachability), sanitized and forwarded through a
  token-validated Edge tunnel; diagnostics (status + generic test
  event) for admins. See [security model](docs/SECURITY.md) and
  [PostHog](docs/POSTHOG.md).

## Technology stack

| Technology | Role in DentalLife |
| --- | --- |
| React 19 + TypeScript (strict) | The entire clinical UI; strict types are the first contract check |
| Vite + Tailwind CSS 4 | Build, bundling, and CSS-first design tokens |
| Radix primitives + custom shell | Accessible dialogs/menus/controls without a component-library lock-in |
| TanStack Query | Server state (queries, mutations, cache isolation per identity) |
| Supabase (PostgreSQL, Auth, Edge) | Database, RLS-enforced authorization, transactional RPCs, six Deno Edge Functions |
| Cloudflare Pages + R2 | Static hosting with enforced CSP; private clinical-file storage |
| MiniSearch / pg_trgm | Client-side patient index + server-side clinical-text similarity |
| PostHog (browser SDK lazy; REST adapter on Edge) | Sanitized error reporting; no-op when the project key is unset |
| zxcvbn-ts (lazy chunk) | Local password-strength estimation on set-password screens only |
| Motion + custom springs | Purposeful microinteraction; reduced-motion respected everywhere |

Pinned tool versions live in `.node-version`, `.nvmrc`, `.tool-versions`,
and `package.json` `engines` (Node `>=26.14.0 <27`, npm `>=11.21.3 <12`,
Deno 2.9.8, Supabase CLI 3.6.x via deploy script).

## Architecture at a glance

```mermaid
flowchart LR
  Browser["Staff browser (PWA)"] -->|static shell| Pages["Cloudflare Pages"]
  Browser -->|identity| Auth["Supabase Auth"]
  Browser -->|reads: Data API + RLS| PG[("PostgreSQL<br/>public + internal")]
  Browser -->|writes: transactional RPCs| PG
  Browser -->|invites, files, calendar| Edge["Supabase Edge Functions<br/>(6, incl. posthog-tunnel)"]
  Edge -->|service role, after re-authz| PG
  Edge -->|presign / promote| R2[("Cloudflare R2<br/>private bucket")]
  Browser -->|direct, short-lived| R2
  Edge -->|invitation payloads only| GCal["Google Calendar API"]
  Browser -.->|PostHog payloads via tunnel| Edge
  Edge -.->|forwarded payloads| PostHog["PostHog ingest"]
```

The load-bearing idea: **authentication proves who you are; the database
decides what you may do.** Supabase Auth identities grant nothing by
themselves — an active `staff` row (provisioned only by invitation
acceptance) plus PostgreSQL RLS and RPC checks authorize every action.
Details: [architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE.md),
[security model](docs/SECURITY.md), [Edge Functions](docs/EDGE_FUNCTIONS.md).

### Repository layout

| Path | What lives there |
| --- | --- |
| `src/app/` | Providers, router, auth/capability guards, shell layout, `/welcome` onboarding gate wiring |
| `src/features/` | Domain features: `appointments`, `auth`, `clinical-records`, `dashboard`, `onboarding`, `patient-files`, `patients`, `profile`, `public`, `settings`, `team`, `treatments` — each with its own `api/`, `components/`, `pages/`, `model/` as needed |
| `src/shared/` | Reusable UI primitives/composites/shell, `lib` (preferences, dates, errors, messages), styles/tokens, config |
| `src/infrastructure/` | Typed Supabase client, generated DB types, PostHog bootstrap — with feature `api/` layers, the only code allowed to import Supabase |
| `src/main.tsx`, `src/sw.ts` | App entry; service worker (static shell only) |
| `supabase/migrations/` | Append-only PostgreSQL migrations (source of schema truth) |
| `supabase/functions/` | Six Edge Functions + `_shared/` envelope (see [Edge Functions](docs/EDGE_FUNCTIONS.md)) |
| `supabase/tests/` | pgTAP database suites |
| `docs/` | All product/architecture/operations documentation ([index](docs/README.md)) |
| `scripts/` | Architecture/boundary checks, precache validation, Edge deploy |

Day to day: short-lived feature branches merged to `main` (the only
production source branch), releases tagged `vX.Y.Z` on the exact
deployed commit. Routes stay in `src/app`, domain logic in
`src/features`, reusable UI in `src/shared`; only `src/infrastructure`
and feature `api/` layers may import Supabase (enforced by
`npm run arch:check`).

## Prerequisites

| Tool | Version | Source of truth |
| --- | --- | --- |
| Node.js | 26.14.x (`>=26.14.0 <27`) | `.nvmrc` / `.node-version` / `package.json` |
| npm | 11.x (`>=11.21.3 <12`) | `package.json` engines |
| Docker | current | required by the local Supabase stack |
| Supabase CLI | 3.6.x | `scripts/deploy-edge-functions.sh` (`npx supabase@3.6.0 …`) or a local install |
| Deno | 2.9.8 | `.tool-versions` |

## Local setup

```bash
npm ci
cp .env.example .env.local   # then set VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
supabase start               # local stack (Docker) — migrations + Auth + mailer
npm run dev                  # http://localhost:5173
```

Then create the first local administrator — the local stack seeds no
users. The step-by-step recipe (sign up, confirm via the local mailer,
insert the local `super_admin` staff row) is in
[local development](docs/getting-started/local-development.md). **Never
develop against the production database** — the linked Supabase project
is production; local work uses the local stack.

Verify your setup any time with:

```bash
npm run verify               # lint + arch + typecheck + tests + build + audit (the CI gate)
supabase test db             # pgTAP database suite (local stack, Docker)
```

## Environment variables (summary)

Full table (public vs secret, every consumer): [environment variables](docs/getting-started/environment.md).

| Variable | Where | Notes |
| --- | --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | `.env.local` (frontend, public) | Local stack URL + publishable key. Never a `VITE_*` service-role key. |
| `VITE_POSTHOG_KEY`, `VITE_POSTHOG_HOST` | frontend (public) | Optional; unset disables PostHog browser reporting (local dev/tests). |
| `DENTALLIFE_APP_URL` (+ optional `DENTALLIFE_ALLOWED_ORIGINS`) | Edge secrets | Exact frontend origin for invitation links + CORS. |
| `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Edge secrets (keys are secret) | Private clinical-file bucket. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ACCOUNT_EMAIL` | Edge secrets (secret where noted in the full table) | Fixed clinic Google connection for invitations. |
| `POSTHOG_PROJECT_TOKEN` (+ optional `POSTHOG_HOST`/`POSTHOG_RELEASE`) | Edge secrets | PostHog tunnel validation + Edge capture. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, … | platform-injected | Never set by hand in production. |

## Commands

From `package.json` `scripts` (verified against the file):

| Command | Description |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | `tsc -b && vite build` + PWA precache validation |
| `npm run build:test` | Test-config build (`.playwright-build`) |
| `npm run preview` / `npm run preview:test` | Preview a production / test build |
| `npm run lint` | oxlint |
| `npm run typecheck` | Strict TypeScript (`tsc -b`) |
| `npm test` | Vitest (unit + component + integration) |
| `npm run test:unit` | Feature API unit tests |
| `npm run test:component` | Component tests |
| `npm run test:integration` | Integration tests |
| `npm run test:coverage` | Vitest with coverage |
| `npm run arch:check` | Frontend module-boundary check |
| `npm run db:types` | Regenerate Supabase DB types (linked project) |
| `npm run db:types:check` | Fail if generated types drift from the linked project schema |
| `npm run verify` | lint + arch + typecheck + tests + build + `npm audit --omit=dev` (the CI gate) |

## Documentation map

Start with the [documentation index](docs/README.md). Highlights:

| Need | Read |
| --- | --- |
| Set up and run the project | [Getting started](docs/getting-started/index.md) · [Local development](docs/getting-started/local-development.md) · [Environment variables](docs/getting-started/environment.md) · [Troubleshooting](docs/getting-started/troubleshooting.md) · [Product brief](docs/getting-started/product.md) |
| Understand the system | [Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Security model](docs/SECURITY.md) |
| Work on a feature | [Feature guides](docs/features/) — patients, visits & treatments, appointments, clinical files, team & access, search, settings & PWA, onboarding |
| Look up contracts | [RPC reference](docs/reference/rpc-functions.md) · [Edge Functions](docs/EDGE_FUNCTIONS.md) · [Permissions](docs/reference/permissions.md) · [Google Calendar invitations](docs/GOOGLE_CALENDAR.md) |
| Extend the codebase | [Coding conventions](docs/development/coding-conventions.md) · [Testing](docs/development/testing.md) · [Adding a feature](docs/development/adding-a-feature.md) · [Migrations](docs/development/migrations.md) · [UI development](docs/development/ui-development.md) · [Design system](DESIGN.md) |
| Release and operate | [Changelog](CHANGELOG.md) · [Release procedure](docs/RELEASE_PROCEDURE.md) · [Maintenance](docs/operations/maintenance.md) · [Incident response](docs/operations/incident-response.md) · [Readiness register](docs/PRODUCTION_READINESS.md) |
| Why things are this way | [Architecture decision records](docs/decisions/index.md) |

## Deployment overview

Releases are coordinated and explicit (see
[release procedure](docs/RELEASE_PROCEDURE.md) for the ordered steps,
rollback, and forward-recovery notes): apply additive migrations →
deploy Edge Functions (`scripts/deploy-edge-functions.sh`, explicit
`SUPABASE_PROJECT_REF` required) → confirm Auth dashboard configuration
→ deploy the frontend to Cloudflare Pages from a clean tree
(`npx wrangler pages deploy dist --branch main --commit-dirty=false`)
→ apply any retirement migration last → inspect production (including
the `/welcome` onboarding route) → record the deployment. Frontend and
database roll back independently; migrations are never rolled back by a
frontend rollback.

## Security and privacy in brief

Clinical data never leaves the clinic's own Supabase/Cloudflare
infrastructure. The browser holds no clinical cache (in-memory only,
identity-fenced); the service worker precaches only the static shell.
Files sit in a private bucket behind per-request authorization and
60-second preview links. See the [security model](docs/SECURITY.md)
and [privacy policy](https://dentallife-hospital-management-system.pages.dev/privacy).

## Project status

DentalLife is in production at
`dentallife-hospital-management-system.pages.dev`, currently at
`v1.7.0`. Canonical repository (owned by the `dentallife` GitHub
organization since the 2026-12-16 transfer):
`https://github.com/dentallife/clinic-management-system` (tagged on the exact deployed commit; see
[CHANGELOG.md](CHANGELOG.md) for history through v1.1.0 and GitHub
releases thereafter). The findings register in
[docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md) is the
single tracking record for limitations and remaining owner decisions
(legal review, privileged-action risk acceptance, Super Admin recovery
custody).
