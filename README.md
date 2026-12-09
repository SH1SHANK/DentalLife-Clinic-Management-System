# DentalLife Clinic Management System

Internal single-clinic practice management application for DentalLife (React 19, Vite, TypeScript, Tailwind/shadcn + custom shell UI, Supabase Auth, PostgreSQL RLS, and Supabase Edge Functions).

## Architecture & Security

- **Authentication & RBAC**: Single-clinic (`DentalLife Clinic`) three-role hierarchy (`super_admin`, `admin`, and `staff`). `auth.users` owns identity and verified email, `public.users` owns profile metadata, and `public.clinic_members` is the single authoritative source for role and activation status. See [docs/SECURITY.md](docs/SECURITY.md).
- **Database & Migrations**: PostgreSQL schema, `internal` non-exposed schema, RLS policies, column-level grants, audit logging, and pgTAP tests live in `supabase/`. Generated types live in `src/infrastructure/supabase/database.types.ts`. See [docs/DATABASE.md](docs/DATABASE.md).
- **Google Calendar Sync**: Outbox-backed appointment synchronization with worker lease fencing and OAuth 2.0 setup are documented in [docs/GOOGLE_CALENDAR.md](docs/GOOGLE_CALENDAR.md).
- **Edge Functions**: CORS, structured redacted logging, and deployment are documented in [docs/EDGE_FUNCTIONS.md](docs/EDGE_FUNCTIONS.md).
- **Design System & Shell**: Application-owned primitives (`src/shared/ui/primitives/`), composites (`src/shared/ui/composites/`), modular shell (`src/shared/ui/shell/`), and semantic shell tokens (`src/shared/styles/shell.css`) are documented in [DESIGN.md](DESIGN.md).

## Toolchain

Pinned runtime and CLI versions (enforced in CI and `.node-version` / `.nvmrc` / `.tool-versions` / `package.json` `engines`):

| Tool | Version | Source |
| --- | --- | --- |
| Node.js | `26.14.0` | `.node-version`, `.nvmrc`, `.tool-versions`, `package.json` |
| Deno | `2.9.8` | `.tool-versions`, `.github/workflows/ci.yml` |
| Supabase CLI | `3.5.0` | `.github/workflows/ci.yml`, `scripts/deploy-edge-functions.sh` |

## Frontend architecture

Feature-first modular monolith. Dependencies point inward only:

```
src/app/                 application composition, routing, layout, error boundary
src/features/<feature>/  auth, patients, appointments, clinical-records, treatments,
                         patient-files, dashboard, team, profile, settings
                         (api/, components/, pages/, model/ only where needed)
src/shared/              ui/ (primitives, composites, shell), lib/, styles/, config/
src/infrastructure/      supabase/ (typed client + generated database types)
src/main.tsx             minimal entry point
```

Feature ownership, public APIs, and the enforced dependency rules are documented in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Run `npm run arch:check` to validate boundaries.

## Local Development

```bash
npm ci
supabase start          # requires Docker; local Auth site_url is http://localhost:5173
supabase db reset       # applies all migrations + supabase/seed/mock-data.sql
npm run dev             # starts Vite at http://localhost:5173
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` (see `.env.example`). Never expose `SUPABASE_SERVICE_ROLE_KEY` or Google OAuth secrets in frontend environment variables.

## Authentication and team access

The auth provider restores the Supabase session and checks clinic membership before the workspace opens. Team controls follow the clinic role and target membership. Staff work with patients and appointments, admins also manage the team and calendar connection, and super-admin can change staff roles. [Architecture](docs/ARCHITECTURE.md) · [Security model](docs/SECURITY.md) · [Phase 6 report](PHASE_06_REPORT.md)

## Verification & Database Types

```bash
npm run lint              # oxlint
npm run typecheck         # tsc -b (strict mode across src, vite.config.ts, tests)
npm run build             # tsc -b && vite build
npm test                  # Vitest unit, component & integration tests
npm run test:coverage     # Vitest with v8 coverage report
npm run test:e2e          # Playwright E2E against isolated local Supabase
npm run db:types          # regenerate src/infrastructure/supabase/database.types.ts from local Supabase
npm run db:types:check    # verify zero schema type drift against local Supabase
cd supabase/functions && deno check _shared/*.ts && deno task test
supabase test db          # pgTAP schema & RLS suite (requires Docker)
```


Run role and visual tests against a dedicated local stack from the project folder. The suite reads its endpoint and credentials from the selected Supabase CLI stack, builds the production bundle against that local endpoint, and uses synthetic accounts and patients.

```bash
npx playwright install chromium
supabase start --stack hms-auth-test --eager
SUPABASE_STACK=hms-auth-test supabase test db
SUPABASE_STACK=hms-auth-test npm run db:types:check
SUPABASE_STACK=hms-auth-test npm run test:e2e
```

Automated tests fail closed against production: every Supabase endpoint a test resolves must be loopback, and the browser suite builds into `.playwright-build` through `vite.test.config.ts` instead of `dist`. See [test environment isolation](docs/SECURITY.md#test-environment-isolation).
