# DentalLife Clinic Management System

Internal single-clinic practice management application for DentalLife (React 19, Vite, TypeScript, Tailwind/shadcn + custom shell UI, Supabase Auth, PostgreSQL RLS, and Supabase Edge Functions).

## Architecture & Security

- **Staff access**: Supabase Auth identifies the user. `public.staff` owns the profile, role and account status. See [security](docs/SECURITY.md).
- **Database & Migrations**: PostgreSQL schema, `internal` non-exposed schema, RLS policies, column-level grants, audit logging, and pgTAP tests live in `supabase/`. Generated types live in `src/infrastructure/supabase/database.types.ts`. See [docs/DATABASE.md](docs/DATABASE.md).
- **Appointments**: PostgreSQL owns the schedule. [Google Calendar](docs/GOOGLE_CALENDAR.md) only handles optional invitations.
- **Files**: Private Cloudflare R2 objects, with authorization and lifecycle state in PostgreSQL. See [Edge configuration](docs/EDGE_FUNCTIONS.md).
- **Edge Functions**: CORS, structured redacted logging, and deployment are documented in [docs/EDGE_FUNCTIONS.md](docs/EDGE_FUNCTIONS.md).
- **Design System & Shell**: Application-owned primitives (`src/shared/ui/primitives/`), composites (`src/shared/ui/composites/`), modular shell (`src/shared/ui/shell/`), and semantic shell tokens (`src/shared/styles/shell.css`) are documented in [DESIGN.md](DESIGN.md).
- **Production readiness**: the maintained findings register, release gates, and programme status live in [docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md); historical phase reports are archived under `docs/archive/`.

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
npm run dev             # starts Vite at http://localhost:5173
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` (see `.env.example`). Never expose `SUPABASE_SERVICE_ROLE_KEY` or Google OAuth secrets in frontend environment variables.

## Authentication and team access

The workspace requires an active staff account. Admins manage staff and the Google connection; only the super-admin manages admin roles. Local migrations do not seed users. Use an authorized development stack with an existing verified administrator for staff workflows. See [Phase 12](docs/archive/PHASE_12_REPORT.md) before changing environments.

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
