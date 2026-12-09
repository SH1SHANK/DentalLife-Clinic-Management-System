# Frontend Architecture (authoritative)

Feature-first modular monolith. Dependencies point inward; boundaries are enforced by `scripts/check-arch-boundaries.mjs` in `npm run arch:check` and CI.

## Layers

| Layer | Path | May import |
| --- | --- | --- |
| Application | `src/app/**`, `src/main.tsx` (root) | app, feature public `index.ts` or feature `pages/*`, shared, infrastructure |
| Features | `src/features/<feature>/**` | own feature internals, other features' `index.ts` only, shared, infrastructure |
| Shared | `src/shared/**` | shared only |
| Infrastructure | `src/infrastructure/**` | infrastructure, shared |

Additional rules: no circular dependencies, no unresolved internal imports, and UI components (`src/shared/ui/**`, `src/features/*/components/**`) must not import Supabase clients. Application routes remain lazy per page.

## Ownership and public APIs

| Owner | Contains | Public API (`index.ts`) |
| --- | --- | --- |
| `app` | `App.tsx` (session/access gates, router, lazy pages), `ErrorBoundary.tsx`, `layout/ShellLayout.tsx` | not importable by features |
| `auth` | `api/clinic-auth.ts` (interim: auth + team directory + profile + Google Calendar), `components/{LoginCard,AccessStatusScreen}`, `pages/CreateAccountPage` | components/pages, access resolution, team/profile/Google Calendar operations and types |
| `patients` | `api/{patient-search,patient-record}`, `components/{DateInputWithPicker,InternationalPhoneInput}`, `pages/{PatientsPage,PatientFormPage}` | pages imported by app; `searchPatients`, `getPatientFileUrl`, `DateInputWithPicker` |
| `appointments` | `api/appointments`, `components/{AppointmentDialog,CalendarViews}`, `pages/CalendarPage` | `supabaseAppointmentAdapter`, appointment types |
| `clinical-records` | `model/clinic.ts` (interim shared vocabulary: blood groups, sex options, treatment types, email/image helpers) | constants, `isValidEmail`, `downscaleImage`, `TreatmentType` |
| `treatments` | `components/TreatmentDoneSection` | `TreatmentDoneSection`, `TreatmentDraft` |
| `patient-files` | `components/PhotosDocumentsSection` | `PhotosDocumentsSection`, `SavedPatientFile`, `StagedPatientFile` |
| `dashboard`, `team`, `profile`, `settings` | pages only (they consume other features' public APIs) | pages imported directly by `app` router |
| `shared` | `ui/primitives`, `ui/composites`, `ui/shell` (+ header context/hooks), `lib`, `styles`, `config` | entire shared surface (no feature imports) |
| `infrastructure` | `supabase/client.ts`, `supabase/database.types.ts` | typed client, `isSupabaseConfigured` |

## Global tokens and shell styles

- `src/shared/styles/index.css` — design tokens, base layer, patient-form scope, editorial utilities.
- `src/shared/styles/shell.css` — `--shell-*` and `.app-shell*` tokens owned by the shared shell.
- Ownership rule: token changes belong to shared styles; features must not redefine global tokens. The patient-form pink register remains scoped under `.patient-form-scope`.

## Shell hooks

`useShellHeader` / `usePatientSearch` and the header context live in `src/shared/ui/shell/shell-header-context.tsx` and are re-exported from `src/shared/ui/shell`. Feature pages import them from `@/shared/ui/shell`; only `src/app/layout/ShellLayout.tsx` renders the provider.

## Adding a feature

1. Create `src/features/<name>/{api,components,pages,model}` only for the directories you need.
2. Export the deliberate public surface from `src/features/<name>/index.ts`; keep other files private.
3. Import other features only through their `index.ts`.
4. Add `*.test.ts(x)` beside the unit under test; keep cross-feature integration and Playwright tests centralized in `tests/`.
5. Run `npm run verify` and `npm run arch:check`.

## Enforcement

```bash
npm run arch:check   # boundaries + cycles + unresolved imports
npm run verify       # lint, arch, typecheck, build, coverage tests
```

The checker is regression-tested in `tests/integration/architecture.test.ts` (repository passes; a shared→feature fixture is rejected). CI runs `npm run arch:check` in the frontend job.

## Known follow-ups

- `shared/ui/composites/*` currently import shell context/springs from `shared/ui/shell/shell-context`; shared→shared is allowed, but composite/shell coupling should be reduced in a later pass.
- Mixed-domain services (`auth/api/clinic-auth.ts`, `patients/api/patient-record.ts`, `clinical-records/model/clinic.ts`) keep interim ownership until their feature phases.
- Authenticated Playwright visual snapshots are still missing; the existing E2E spec has no `toHaveScreenshot` baselines.
