# Phase 3 Report — Testing Infrastructure & Application Resilience

## 1. Phase 2 Verification & CI Baseline

- **pgTAP Independence**: Verified that `supabase/tests/00_schema_and_rls.sql` preserves all 38 security, RLS, and integrity guarantees independently of `supabase/seed/mock-data.sql` row counts and execution dates (appointment fixtures isolated to `2099-01-15`; Super Admin `access_requests` assertion scoped to `where email = 'pending@example.test'`).
- **GitHub Actions Verification**: Pushed Phase 1–2 commits (`77b7ae1`) to `origin/main` and verified CI run `4829974` passed across all jobs in 46s.

## 2. Testing Architecture & Dependency Decisions

- **Unit, Component & Integration**: `vitest` (`5.1.2`) + `@vitest/coverage-v8` + `jsdom` + `@testing-library/react` + `@testing-library/jest-dom` + `@testing-library/user-event` + `msw` (`2.x`).
  - Replaced `node --test` with Vitest as the single frontend test runner, eliminating runner duplication while preserving all 20 existing assertions.
  - `vitest.config.ts` shares the `@/` alias with `vite.config.ts` and injects synthetic local-only `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in `test.env` for deterministic MSW interception.
- **E2E**: `@playwright/test` (`chromium`) running against an isolated local Supabase stack (`supabase status --output-format json`) + Vite dev server at `http://localhost:5173`.
- **Strict Type-Checking**: `tsconfig.test.json` includes `tests/**/*.ts`, `tests/**/*.tsx`, `vitest.config.ts`, and `playwright.config.ts` under `"strict": true`.

## 3. Test Inventory & Covered Workflows

| Layer | File | Tests | Workflows Covered |
| --- | --- | --- | --- |
| Unit | `tests/unit/appointments.test.ts` | 5 | Slot validation, overlap lane layout, 23P01 conflict mapping, lifecycle transitions, invite email validation |
| Unit | `tests/unit/clinic-auth.test.ts` | 7 | Auth error mapping, role labels, access resolution fallback, avatar upload rollback, OTP/password checks |
| Unit | `tests/unit/patient-record.test.ts` | 5 | OP conflict check, file batch progress/error handling, deletion errors, thumbnail signing & Kolkata dates |
| Unit | `tests/unit/patient-search.test.ts` | 3 | Search filter normalization/escaping, `limit+1` pagination, new-patient prefill classification |
| Component | `tests/component/error-boundary.test.tsx` | 3 | ErrorBoundary catch, clinical/stack redaction, retry & reload recovery, `RouteErrorFallback` |
| Component | `tests/component/auth-ui.test.tsx` | 3 | `LoginCard` modes & validation, `update_password`, `AccessStatusScreen` blocked states |
| Component | `tests/component/shell-layout.test.tsx` | 3 | Role-based sidebar links, `Ctrl+K`/Escape command palette, navigation & sign-out |
| Component | `tests/component/appointment-dialog.test.tsx` | 1 | Dialog `role="dialog"`, past-slot validation alert, Escape close |
| Component | `tests/component/photos-documents.test.tsx` | 2 | File staging/removal, saved file confirmation dialog & delete callback |
| Integration (MSW) | `tests/integration/app-auth-routing.test.tsx` | 4 | Session restoration, `/team` redirect for staff, `/team` access for admin, deactivated sign-out, `PASSWORD_RECOVERY` |
| Integration (MSW) | `tests/integration/dashboard-and-patients.test.tsx` | 2 | `DashboardPage` error → retry → empty state; `PatientsPage` error → retry → patient list |
| Integration (MSW) | `tests/integration/team-and-patient-form.test.tsx` | 2 | `TeamPage` error → refresh → members/requests; `PatientFormPage` accessible validation summary |
| E2E (Playwright) | `tests/e2e/auth-and-clinic.spec.ts` | 1 | Real sign-in against isolated local Supabase, seeded patients list, staff `/team` route block |
| Backend (Deno) | `supabase/functions/_shared/*_test.ts` | 26 | Auth handlers, RBAC, CORS, OAuth state/token crypto, Google Calendar sync worker |
| Database (pgTAP) | `supabase/tests/00_schema_and_rls.sql` | 38 | Schema constraints, triggers, RLS, column grants, audit/revision immutability |

**Totals**: 40 Vitest tests + 1 Playwright E2E test + 26 Deno tests + 38 pgTAP tests = **105 automated tests**.

## 4. Coverage Baseline & Remaining Gaps

Vitest v8 coverage baseline (`npm run test:coverage` across `src/**/*.{ts,tsx}`, excluding `src/types/database.ts` and `src/main.tsx`):

- **Statements**: `43.48%`
- **Branches**: `37.65%`
- **Functions**: `41.04%`
- **Lines**: `45.44%`

**Remaining gaps** (targeted in Phases 4–5):
- `CalendarViews.tsx`, `CalendarPage.tsx`, `ProfilePage.tsx`, `SettingsPage.tsx`, and `CreateAccountPage.tsx` have 0% unit/component coverage; `PatientFormPage.tsx` (41.97%) and `dashboard-shell.tsx` (66.41%) will gain deeper coverage as they are decomposed in Phases 4–5.

## 5. Application Resilience Improvements (A-14)

- Added `src/components/ErrorBoundary.tsx` exporting `ErrorBoundary`, `AppErrorFallback`, and `RouteErrorFallback` with `role="alert"` / `aria-live="assertive"`, safe `"Try again"` and `"Reload page"` actions, and zero exposure of raw error messages, stack traces, or clinical records.
- Wrapped root `<App />` in `<ErrorBoundary>` in `src/main.tsx`, wrapped `<RouterProvider>` in `<ErrorBoundary>` in `src/App.tsx`, and added `errorElement: <RouteErrorFallback />` to the shell route in `src/App.tsx`.

## 6. CI Configuration & Verification Results

Updated `.github/workflows/ci.yml`:
- `frontend`: runs `npm run lint`, `npm run typecheck`, `npm run build`, and `npm run test:coverage`, uploading `coverage/` as `frontend-coverage`.
- `edge-functions`: runs `deno check _shared/*.ts` and `deno task test` with Deno cache.
- `database-and-e2e`: installs Playwright Chromium (cached), runs `supabase start`, `supabase db reset`, `supabase test db`, `npm run db:types:check`, and `npm run test:e2e` against isolated local Supabase, uploading `playwright-report/` and `test-results/` on failure.

**Local verification (after final edit)**:
- `npm run lint`: **PASS** (0 errors, 29 warnings).
- `npm run typecheck`: **PASS** (0 errors across `src/`, `vite.config.ts`, `tests/**`, `vitest.config.ts`, `playwright.config.ts`).
- `npm run build`: **PASS**.
- `npm run test:coverage`: **PASS** (12 files, 40/40 tests).
- `npm run test:e2e`: **PASS** (1/1 Playwright test against local Supabase).
- `deno check _shared/*.ts && deno task test`: **PASS** (26/26).
- `supabase test db && npm run db:types:check`: **PASS** (38/38 pgTAP, 0 type drift).

## 7. Changed Files & Remaining Risks

- **Added**: `vitest.config.ts`, `playwright.config.ts`, `src/components/ErrorBoundary.tsx`, `tests/setup.ts`, `tests/mocks/{handlers,server}.ts`, `tests/helpers/{fixtures,render}.tsx`, `tests/component/*.test.tsx` (5 files), `tests/integration/*.test.tsx` (3 files), `tests/e2e/auth-and-clinic.spec.ts`, `PHASE_03_REPORT.md`.
- **Modified**: `package.json`, `package-lock.json`, `tsconfig.test.json`, `.gitignore`, `src/main.tsx`, `src/App.tsx`, `.github/workflows/ci.yml`, `README.md`, and moved `tests/*.test.ts` → `tests/unit/*.test.ts`.
- **Remaining risks**: `database-and-e2e` CI job adds Playwright browser execution after `supabase start`; verify its remote execution on push.
