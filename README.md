# DentalLife

DentalLife is the internal clinical workspace for a single dental practice in
Chennai, Tamil Nadu, India. It runs patient records, visits and treatments,
the appointment calendar, clinical files, and team access in one
authenticated application — designed so the administrative side of care
stays quiet and the clinical side stays organised.

This README is the front door. For depth, follow the documentation index
below; every claim here is backed by the linked guide.

## What it does

- **Patients** — directory, registration, and a longitudinal record (visits,
  treatments, files) per patient. See [feature guide](docs/features/patients.md).
- **Clinical records** — transactional visit charting with append-only
  amendments; treatments and their sessions stay attached to the visits
  that produced them. See [visits & treatments](docs/features/visits-treatments.md).
- **Appointments** — PostgreSQL-owned scheduling with overlap protection
  and clinic-hours enforcement; optional one-way Google Calendar
  invitations (never the source of truth). See [appointments](docs/features/appointments.md).
- **Clinical files** — photos, scans, and PDFs in private Cloudflare R2
  storage, authorized per-request with short-lived presigned links.
  See [clinical files](docs/features/clinical-files.md).
- **Team & access** — invitation-only onboarding (manual link sharing, no
  email provider), password-free access requests, role administration.
  See [team & access](docs/features/team-and-access.md).
- **Search** — an intent-routed, typo-tolerant palette and directory
  search that never fuzzy-matches identifiers. See [search](docs/features/search.md).
- **PWA** — installable, offline-capable static shell (no clinical data
  cached), prompt-based updates. See [settings & PWA](docs/features/settings-pwa.md).

## Technology stack

| Technology | Role in DentalLife |
| --- | --- |
| React 19 + TypeScript (strict) | The entire clinical UI; strict types are the first contract check |
| Vite + Tailwind CSS 4 | Build, bundling, and CSS-first design tokens |
| Radix primitives + custom shell | Accessible dialogs/menus/controls without a component-library lock-in |
| TanStack Query | Server state (queries, mutations, cache isolation per identity) |
| Supabase (PostgreSQL, Auth, Edge) | Database, RLS-enforced authorization, transactional RPCs, Deno Edge Functions |
| Cloudflare Pages + R2 | Static hosting with enforced CSP; private clinical-file storage |
| MiniSearch / pg_trgm | Client-side patient index + server-side clinical-text similarity |
| zxcvbn-ts (lazy chunk) | Local password-strength estimation on set-password screens only |
| Motion (Motion One lineage) + custom springs | Purposeful microinteraction; reduced-motion respected everywhere |

Pinned tool versions live in `.node-version`, `.nvmrc`, `.tool-versions`,
and `package.json` `engines` (Node 26.14, Deno 2.9.8, Supabase CLI 3.6.x).

## Architecture at a glance

```mermaid
flowchart LR
  Browser["Staff browser (PWA)"] -->|static shell| Pages["Cloudflare Pages"]
  Browser -->|identity| Auth["Supabase Auth"]
  Browser -->|reads: Data API + RLS| PG[("PostgreSQL<br/>public + internal")]
  Browser -->|writes: transactional RPCs| PG
  Browser -->|invitest files, calendar| Edge["Supabase Edge Functions"]
  Edge -->|service role, after re-authz| PG
  Edge -->|presign / promote| R2[("Cloudflare R2<br/>private bucket")]
  Browser -->|direct, short-lived| R2
  Edge -->|invitation payloads only| GCal["Google Calendar API"]
```

The load-bearing idea: **authentication proves who you are; the database
decides what you may do.** Supabase Auth identities grant nothing by
themselves — an active `staff` row (provisioned only by invitation
acceptance) plus PostgreSQL RLS and RPC checks authorize every action.
Details: [architecture overview](docs/ARCHITECTURE.md), [security model](docs/SECURITY.md).

## Quick start

```bash
npm ci
cp .env.example .env.local   # then set the two VITE_SUPABASE_* values
supabase start               # local stack (Docker) — migrations + Auth + mailer
npm run dev                  # http://localhost:5173
```

Then create the first local administrator — the local stack seeds no
users. The step-by-step recipe (sign up, confirm via local mailer pit,
insert the local `super_admin` staff row) is in
[local development](docs/getting-started/local-development.md). Never
develop against production clinical data.

Verify your setup any time with:

```bash
npm run verify               # lint + arch + typecheck + tests + build + audit (the CI gate)
supabase test db             # pgTAP database suite (local stack, Docker)
```

## Documentation map

| Need | Read |
| --- | --- |
| Set up and run the project | [Getting started](docs/getting-started/index.md) · [Local development](docs/getting-started/local-development.md) · [Environment variables](docs/getting-started/environment.md) · [Troubleshooting](docs/getting-started/troubleshooting.md) |
| Understand the system | [Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Security model](docs/SECURITY.md) |
| Work on a feature | [Feature guides](docs/features/) — patients, visits & treatments, appointments, clinical files, team & access, search, settings & PWA |
| Look up contracts | [RPC reference](docs/reference/rpc-functions.md) · [Edge Functions](docs/EDGE_FUNCTIONS.md) · [Permissions](docs/reference/permissions.md) |
| Extend the codebase | [Coding conventions](docs/development/coding-conventions.md) · [Testing](docs/development/testing.md) · [Adding a feature](docs/development/adding-a-feature.md) · [Migrations](docs/development/migrations.md) · [UI development](docs/development/ui-development.md) · [Design system](DESIGN.md) |
| Release and operate | [Release procedure](docs/RELEASE_PROCEDURE.md) · [Maintenance](docs/operations/maintenance.md) · [Incident response](docs/operations/incident-response.md) · [Readiness register](docs/PRODUCTION_READINESS.md) |
| Why things are this way | [Architecture decision records](docs/decisions/index.md) |

## Development and deployment workflow

Day to day: branch from `feat/post-phase-11-work`, run `npm run verify`
plus `supabase test db` on the local stack, and keep routes in
`src/app`, domain logic in `src/features`, reusable UI in `src/shared`.
Only `src/infrastructure` and feature `api/` layers may import Supabase
(enforced by `npm run arch:check`).

Releases are coordinated and explicit: migrations (except the final
retirement drop) → Edge Functions → Auth configuration → Pages deploy →
retirement migration last. The full, ordered procedure with rollback
and forward-recovery notes is [docs/RELEASE_PROCEDURE.md](docs/RELEASE_PROCEDURE.md).

## Security and privacy in brief

Clinical data never leaves the clinic's own Supabase/Cloudflare
infrastructure. The browser holds no clinical cache (in-memory only,
identity-fenced); the service worker precaches only the static shell.
Files sit in a private bucket behind per-request authorization and
60-second preview links. See the [security model](docs/SECURITY.md)
and [privacy policy](https://dentallife-hospital-management-system.pages.dev/privacy).

## Project status

DentalLife is in production at
`dentallife-hospital-management-system.pages.dev`, deployed from this
branch. Authentication is owner-verified and accepted. The findings
register in [docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md)
is the single tracking record for limitations and remaining owner
decisions (legal review, privileged-action risk acceptance, Super
Admin recovery custody).
