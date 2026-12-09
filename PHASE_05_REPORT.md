# Phase 5 — Feature-First Architecture & Dependency Boundaries

Status: structural migration complete and locally verified. No backend, schema, auth-behavior, UI-design or product changes. Not pushed to the remote (GitHub Actions therefore not executed against the final commit — see Risks).

## Final repository tree (source)

```
src/
  main.tsx                       minimal entry (StrictMode + ErrorBoundary + App)
  app/
    App.tsx                      session/access gates, lazy routes, router, toaster
    ErrorBoundary.tsx
    layout/ShellLayout.tsx       navigation config, header state, ⌘K palette, footer
  features/
    auth/{api/clinic-auth(+test),components/{LoginCard,AccessStatusScreen,auth-ui.test},pages/CreateAccountPage,index}
    patients/{api/{patient-search(+test),patient-record(+test)},components/{DateInputWithPicker,InternationalPhoneInput},pages/{PatientsPage,PatientFormPage},index}
    appointments/{api/appointments(+test),components/{AppointmentDialog(+test),CalendarViews},pages/CalendarPage,index}
    clinical-records/{model/clinic,index}
    treatments/{components/TreatmentDoneSection,index}
    patient-files/{components/PhotosDocumentsSection(+test),index}
    dashboard/{api/dashboard,pages/DashboardPage}
    team/pages/TeamPage
    profile/pages/ProfilePage
    settings/pages/SettingsPage
  shared/
    ui/primitives/* (24), ui/composites/* (6), ui/shell/* (+shell-header-context)
    lib/{date,phone,toast,utils}, styles/{index.css,shell.css}, config/env.ts
  infrastructure/supabase/{client.ts,database.types.ts}
  test-setup.d.ts
tests/ (cross-feature, fixtures, mocks, E2E remain centralized)
  component/{error-boundary,shell-interactions,shell-layout}
  integration/{app-auth-routing,dashboard-and-patients,team-and-patient-form,architecture}
  e2e/auth-and-clinic.spec.ts, helpers/, mocks/, setup.ts
```

Removed: `src/components`, `src/pages`, `src/lib`, `src/types`, `src/index.css`, and empty `src/data`/`src/assets` leftovers. No compatibility re-export layers were introduced.

## Current → target mapping (39 relocations)

| Current | Target | Owner |
| --- | --- | --- |
| `src/App.tsx`, `components/ErrorBoundary.tsx`, `components/layout/ShellLayout.tsx` | `src/app/App.tsx`, `src/app/ErrorBoundary.tsx`, `src/app/layout/ShellLayout.tsx` | app |
| `src/index.css` | `src/shared/styles/index.css` | shared |
| `src/lib/{utils,date,phone,toast}.ts` | `src/shared/lib/*` | shared |
| `src/lib/supabase.ts`, `src/types/database.ts` | `src/infrastructure/supabase/{client,database.types}.ts` | infrastructure |
| `src/lib/clinic.ts` | `src/features/clinical-records/model/clinic.ts` | clinical-records |
| `src/lib/clinic-auth.ts` | `src/features/auth/api/clinic-auth.ts` | auth (interim) |
| `src/components/auth/{LoginCard,AccessStatusScreen}`, `src/pages/CreateAccountPage.tsx` | `src/features/auth/{components,pages}/*` | auth |
| `src/lib/appointments.ts`, `components/calendar/*`, `pages/CalendarPage.tsx` | `src/features/appointments/{api,components,pages}/*` | appointments |
| `src/lib/{patient-search,patient-record}.ts` | `src/features/patients/api/*` | patients (interim) |
| `src/components/patient/{DateInputWithPicker,InternationalPhoneInput}`, `pages/{PatientsPage,PatientFormPage}` | `src/features/patients/{components,pages}/*` | patients |
| `components/patient/TreatmentDoneSection.tsx` | `src/features/treatments/components/` | treatments |
| `components/patient/PhotosDocumentsSection.tsx` | `src/features/patient-files/components/` | patient-files |
| `src/lib/dashboard.ts`, `pages/DashboardPage.tsx` | `src/features/dashboard/{api,pages}/` | dashboard |
| `pages/{TeamPage,ProfilePage,SettingsPage}` | `src/features/{team,profile,settings}/pages/` | team/profile/settings |
| `tests/unit/{appointments,clinic-auth,patient-record,patient-search}.test.ts` | `src/features/{appointments,auth,patients}/api/*.test.ts` | colocated |
| `tests/component/{appointment-dialog,auth-ui,photos-documents}.test.tsx` | `src/features/{appointments,auth,patient-files}/components/*.test.tsx` | colocated |
| shell/error-boundary/integration/E2E tests | unchanged in `tests/` | centralized |

Import rewriting: every internal specifier was re-resolved against the old tree and regenerated for the new location. Node-reachable modules (`features/*/api`, `shared/lib`, `shared/config`, `infrastructure`) use relative imports so Vitest/Node resolution stays alias-free; UI/app use the `@/` alias. Cross-feature imports now go through feature `index.ts` (or explicit page files from the app layer).

## Architectural decisions

- Feature public APIs are explicit, service-focused `index.ts` barrels (no `export *`, no page exports that would defeat lazy routing). Router lazy-loads feature page files directly.
- Shell header hooks/context moved from the app layout into `shared/ui/shell/shell-header-context.tsx`; features import `@/shared/ui/shell`, only the app layout renders the provider.
- Environment presence flag moved to `shared/config/env.ts`; the infrastructure client re-exports it for pages, and UI components import the shared config rather than Supabase.
- `shared/styles/index.css` owns global tokens/base/patient-form scope/editorial utilities; `shared/styles/shell.css` owns `--shell-*` tokens and `.app-shell*` primitives.
- Mixed-domain services keep documented interim ownership instead of risky decomposition (see below).

## Dependency rules (enforced)

| Source | Allowed targets |
| --- | --- |
| `app` (+ root `main.tsx`) | app, feature public `index.ts` or `pages/*`, shared, infrastructure |
| `features/<f>` | own subtree, other features' `index.ts`, shared, infrastructure |
| `shared` | shared only |
| `infrastructure` | infrastructure, shared |

Plus: UI components (`shared/ui/**`, `features/*/components/**`) must not import Supabase clients; no circular dependencies; no unresolved internal imports.

## Ownership and public APIs

See `docs/ARCHITECTURE.md` for the authoritative table. Summary: auth exports auth components/pages plus access resolution, team/profile/Google Calendar operations and types; patients exports `searchPatients`, `getPatientFileUrl`, `DateInputWithPicker`; appointments exports the adapter and appointment types; clinical-records exports clinical vocabulary/validation; treatments and patient-files export their components/types; dashboard/team/profile/settings export only their pages.

## Before / after metrics

| Metric | Before | After |
| --- | --- | --- |
| Source layout | `pages/`, `components/`, `lib/`, `types/` | `app/`, `features/`, `shared/`, `infrastructure/` |
| TS/TSX modules analyzed by graph | 57 | 84 (incl. colocated tests + d.ts) |
| Internal import edges | 214 | 286 |
| Circular dependencies | 0 | 0 |
| Unresolved internal imports | 0 | 0 |
| Feature files / lines | — | 35 / 10,850 |
| Shared files / lines | — | 44 / 4,708 |
| App files / lines | — | 3 / 831 |
| Infrastructure files / lines | — | 2 / 555 |
| Frontend tests | 13 files / 45 tests (centralized) | 14 files / 47 tests (feature-colocated + architecture) |
| Vitest line coverage | — | 46.95% |
| Deno shared tests | 26 | 26 |
| Lint | 0 errors | 0 errors (28 pre-existing warnings) |

## Boundary enforcement

- `scripts/check-arch-boundaries.mjs`: layer rules, cross-feature private-import detection, UI/Supabase separation, unresolved imports, cycle detection; exits 1 with `file → file` evidence.
- `npm run arch:check`; included in `npm run verify` and as a discrete step in the frontend CI job.
- Regression test `tests/integration/architecture.test.ts`: repository passes with 0 cycles; a synthetic `shared → feature` fixture is rejected. This test is part of the 47-test Vitest suite.

## Test relocation and verification

- Feature unit tests now live beside their APIs; feature component tests beside their components. Cross-feature integration, fixtures, MSW handlers, setup and Playwright E2E remain centralized in `tests/`.
- Commands run: `npm run lint` (0 errors), `npm run arch:check` (OK), `npm run typecheck` (clean, strict mode), `npm run build` (success; no ineffective-dynamic-import warnings after routing to page files), `npm run test:coverage` (47/47, coverage 46.95% lines), `deno task test` in `supabase/functions` (26/26).
- Routing, auth gates, RBAC behavior, clinical workflows and visual design were not modified; the migration was mechanical plus the shell-hook/config extractions described above.

## Interim ownership and deferred decomposition

- `features/auth/api/clinic-auth.ts` (auth + team + profile + Google Calendar actions) — interim auth ownership; split during auth/team/profile phases.
- `features/patients/api/patient-record.ts` (patient save + file upload/storage orchestration) — interim patients ownership; file-specific APIs move to patient-files later.
- `features/clinical-records/model/clinic.ts` (treatment vocabulary, blood groups, sex options, email validation, image downscale) — interim vocabulary owner; email/image helpers may move to shared later.
- `shared/ui/composites/*` still import shell context/springs from `shared/ui/shell/shell-context`; both are shared, so the rule passes, but this coupling is a follow-up.
- No button-variant consolidation (behavior preservation), no auth/appointment/team/patient business-logic refactor, no Edge Function or database changes.

## Commits

- `6ade6c2` refactor(frontend): adopt feature-first modules
- `0f7f196` feat(ci): enforce architectural dependency boundaries
- docs commit (this report + `docs/ARCHITECTURE.md`, README/AGENTS/DESIGN/DATABASE path updates, prior `ARCHITECTURE_AUDIT.md`)

## CI and remaining risks (updated in Phase 5.1)

- **Migration history**: Verified that Phase 1 commit `172b6f3` is in `HEAD` ancestry and `supabase migration list --linked` matches 17/17 local and remote migrations with zero drift (the earlier audit note in this section was stale).
- **Phase 5.1 hardening**:
  - Restricted `infrastructure` / `@supabase/supabase-js` imports strictly to `src/infrastructure/**` and `src/features/*/api/**` (moved `isSupabaseConfigured` imports in pages/`ShellLayout` to `@/shared/config/env` and session helpers in `App.tsx` to `@/features/auth`).
  - Decoupled `src/shared/ui/composites/*` from `src/shared/ui/shell/*` via `src/shared/ui/lib/layer-surface.ts`.
  - Resolved the unhandled MSW `manage-staff` request and enabled strict `request:unhandled` failure mode in `tests/setup.ts`.
  - Updated `vitest.config.ts` coverage exclusions to `src/infrastructure/supabase/database.types.ts` and `src/**/*.test.{ts,tsx}`.
  - Added desktop (`1440×900`) and mobile (`390×844`) Playwright screenshot baselines against isolated local Supabase.
