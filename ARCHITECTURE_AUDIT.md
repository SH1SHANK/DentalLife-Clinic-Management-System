# DentalLife — Architecture Audit

> Read-only discovery. No application code, schema, or configuration was modified. This document is the only file added.
> Evidence: tracked source (192 files), import-graph analysis (57 TS/TSX files, 214 internal edges), live catalog queries, CI/config inspection, test runs (`node --test` 20/20), and Supabase advisor/migration state.

## 1. Technology stack and architectural patterns

| Layer | Technology |
| --- | --- |
| UI runtime | React 19.3, React Router 8 (data router), Vite 8 (Rolldown), TypeScript 7.0 |
| Styling | Tailwind CSS 4 via `@tailwindcss/vite`, local shadcn-style primitives, custom "editorial" token layer in `src/index.css`, documented in `DESIGN.md` |
| UI primitives | 24 local files in `src/components/ui` on Radix; custom shell library in `src/components/block` (`dashboard-shell.tsx`, 1,610 lines, 29 exports) |
| Forms | react-hook-form + zod (patient form, auth screens) |
| Data | Supabase JS 2.120 with generated `Database` types; all DB access funnelled through `src/lib/*` |
| Backend | Supabase Postgres 17: `public` API schema + non-exposed `internal` schema, RLS predicates, column-level grants, append-only audit log, pgTAP tests |
| Integrations | 12 Deno 2 Edge Functions (shared modules in `supabase/functions/_shared`), Google Calendar OAuth + outbox worker, PostgREST RPC wrappers, pg_cron/pg_net worker invocation |
| Testing | Frontend: `node --test` on `.ts` lib tests (20). Backend: Deno tests (26) + pgTAP (320-line SQL suite) |
| CI | GitHub Actions: frontend lint/typecheck/build/tests; Deno check/tests; Supabase local reset + pgTAP |

Patterns in use: feature-oriented pages, adapter/repository pattern in `clinic-auth.ts` / `appointments.ts`, local design system, lazy route modules, controlled RBAC via DB RPCs (`current_clinic_access()`), transactional staff-management RPCs (`provision_staff_tx`, `set_staff_role_tx`, `set_staff_status_tx`).

## 2. Repository tree (tracked files; vendor agent docs collapsed)

```
.github/workflows/ci.yml
docs/ (DATABASE, EDGE_FUNCTIONS, GOOGLE_CALENDAR, MOCK_DATA, SECURITY, SECURITY_AUDIT)
scripts/deploy-edge-functions.sh
tests/ (appointments, clinic-auth, patient-record, patient-search).test.ts
supabase/
  config.jsonc, seed.sql, seed/mock-data.sql, supabase.lock
  migrations/ (17 files; 7 foundational, 1 hardening, 9 phase/fix migrations 2026-12-09)
  tests/00_schema_and_rls.sql
  functions/deno.json, deno.lock
    _shared/{clinic-edge,auth-handlers,handlers,calendar-sync,google-calendar}.ts (+ 5 test files)
    12 × <function>/index.ts (3-line entrypoints)
src/
  App.tsx, main.tsx, index.css, App.css
  assets/{hero.png,react.svg,vite.svg}
  hooks/use-mobile.ts
  lib/{appointments,clinic-auth,clinic,dashboard,date,patient-record,patient-search,phone,supabase,toast,utils}.ts
  types/database.ts
  pages/{CalendarPage,CreateAccountPage,DashboardPage,PatientFormPage,PatientsPage,ProfilePage,SettingsPage,TeamPage}.tsx
  components/
    ui/ 24 files (alert, avatar, badge, button, calendar, card, checkbox, command, dialog, empty, field, input, kbd, label, radio-group, select, separator, skeleton, sonner, spinner, table, textarea, toggle, toggle-group)
    block/ dashboard-shell.tsx + dashboard-shell.css
    auth/ {LoginCard,AccessStatusScreen}.tsx
    calendar/ {AppointmentDialog,CalendarViews}.tsx
    patient/ {DateInputWithPicker,InternationalPhoneInput,PhotosDocumentsSection,TreatmentDoneSection}.tsx
    layout/ ShellLayout.tsx
root configs: package.json, tsconfig{,.app,.node}.json, vite.config.ts, components.json, .oxlintrc.json, index.html, .env.example
product/design docs: README.md, PRODUCT.md, DESIGN.md, AGENTS.md
agent tooling (tracked): .agents/ (31 files, vendored shadcn skill docs), .impeccable/ (4 design artifacts), .mcp.json, skills-lock.json, deno.lock
public/ (18 files; brand assets in a folder whose name contains a space)
```

Counts: 192 tracked files (157 product files after tooling), 63 files in `src`, 22 TS files in `supabase/functions`, 17 migrations.

## 3. File/module responsibility inventory

| Area | Files / LOC | Responsibility |
| --- | --- | --- |
| Entry | `main.tsx` (10), `App.tsx` (305) | Root render; session + clinic-access state; auth/recovery gates; lazy routes; router construction; toaster |
| Pages | 8 / 4,883 | Route-level composition and page-local data fetching; role-gated routes inline in `App.tsx:201` |
| UI primitives | 24 / 1,960 | Radix wrappers with token-based styling; no business logic (healthy) |
| Shell block | 2 / 1,722 (1,610 + 112 CSS) | App frame, sidebar, drawer, resize, hover highlight, tabs, menus, popovers, confirm dialog, buttons |
| Layout adapter | `ShellLayout.tsx` / 443 | Navigation config, header context (`useShellHeader`), account footer, scroll restoration, ⌘K palette **and its data fetch** |
| Auth UI | 2 / 912 (`LoginCard` 775) | Four auth modes (sign in, reset, set password, request access) + invite completion flows |
| Calendar UI | 2 / 1,112 (`AppointmentDialog` 521, `CalendarViews` 591) | Day/week/month grids, appointment CRUD dialog, status metadata |
| Patient UI | 4 / 1,203 (`PhotosDocumentsSection` 887) | Phone/date inputs, treatment chips, photo/document staging, uploads, previews, deletion |
| Data/services | 11 / 2,220 (`clinic-auth` 589, `patient-record` 546, `appointments` 429) | Supabase client, typed queries, RPC wrappers, adapters for testability, auth actions, file upload orchestration, date/phone/search helpers |
| Types | `types/database.ts` / 1,025 | Generated Supabase schema types (no regeneration script) |
| Backend functions | 22 / ~3,100 (1,699 prod + 1,354 tests) | HTTP handlers, shared auth/CORS/logging, Google API gateway, sync worker, queue processing |
| Database | 17 migrations / 4,257; pgTAP 320 | Schema, RLS, column grants, audit, visit revisions, internal schema, RPC contracts |
| Tests | 4 node (574) + 5 Deno + 1 pgTAP | Pure-lib tests, handler tests with adapters, schema/RLS tests |
| Docs | 6 / 369 | Database, security, edge functions, Google Calendar, mock data, audit |

### Oversized files (lines)

`dashboard-shell.tsx` 1,610 · `PatientFormPage.tsx` 1,321 · `database.ts` 1,025 (generated) · `PhotosDocumentsSection.tsx` 887 · `LoginCard.tsx` 775 · `TeamPage.tsx` 770 · `DashboardPage.tsx` 765 · `CalendarViews.tsx` 591 · `clinic-auth.ts` 589 · `patient-record.ts` 546.

Naming/structure notes (mostly preference, flagged only where confusing): `components/block` is an unconventional bucket name; `obsidian-dashboard-shell*` class names survive the removal of the `@ui-sdk` "Obsidian" library; `DashboardPage` is titled "Overview" at `/`; `lib/clinic.ts` (domain constants/validation) vs `lib/clinic-auth.ts` (auth + directory + Google Calendar + profile actions) are easy to confuse; `src/data/` exists but is empty (untracked).

## 4. Dependency and boundary analysis

Method: static import graph over `src/**/*.{ts,tsx}` with `@/` and relative resolution.

- **57 modules, 214 internal edges, 0 cycles, 0 unresolved specifiers.**
- Cross-boundary edges: pages→components 68, components→lib 47, pages→lib 30, App→pages 8, App→components 5, lib→types 2.
- **No reverse edges** from `lib`/`types` into UI, and **no direct `supabase.*` calls in pages/components/hooks** (`grep` check). Data access is centralized in `src/lib`, which is the strongest boundary in the repo.
- Highest fan-in: `lib/utils.ts` (33), `lib/supabase.ts` (17), `ui/input.tsx` (12), `lib/date.ts` (12), `ui/alert.tsx` (10), **`components/block/dashboard-shell.tsx` (10)** — every page depends on the 1,610-line block.
- Context surface: `ShellHeaderContext`, `HoverHighlightContext`, `ShellLinkContext`, `ShellDarkContext` (all inside `dashboard-shell.tsx` / `ShellLayout`), plus `useOutletContext` for `{ userRole, userEmail, userName }`. No global store; page state is local.
- Coupling hotspot: pages import `DashboardButton`, `useShellHeader`, and UI primitives directly; pages also import `isSupabaseConfigured` from `lib/supabase` for gating (acceptable) — no page touches the client itself.

## 5. Prioritized architectural findings

### Critical

**A-01 — Migration history does not match repository filenames (deployment reproducibility blocker).**
`supabase/migrations/*` files are timestamped `20261209130000…20261209210000`, but the applied history for project `ivuxbezewdyteqzeizvx` records the same names under different versions: `20261209112429…20261209113624` (all nine phase/fix migrations). Only `20261209105018` matches. Root cause: migrations were applied via tooling that stamps server time, then files were written with local times.
Impact: `supabase db push` to production would treat the repo files as new migrations and attempt to re-apply schema/RLS changes; CI `db reset` hides this because it builds from files. Any structural refactor touching schema must reconcile this first (rename repo files to applied versions, or baseline a fresh history) — do not rename blindly; compare `supabase migration list --linked` first.

### High

**A-02 — TypeScript `strict` is disabled.**
Neither `tsconfig.app.json` nor `tsconfig.node.json` sets `"strict"` (only `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`). In 16.5k lines of `src`, nullability and implicit-any gaps are unchecked. Any structural refactor without strict mode risks silent contract breaks. Recommendation: enable `strict` incrementally per directory before moving modules.

**A-03 — Shell monolith.**
`src/components/block/dashboard-shell.tsx` (1,610 lines, 29 exports) combines: app frame, sidebar (nav sections, hover highlight, collapse/hover-expand, resize handle), mobile drawer with focus trap, tabs, header, menus/popovers, confirm dialog, toast-adjacent UI, and the button system used by every page (fan-in 10). Props surface ~20. Root cause: it was vendored as a component "block" and grew without seams. Impact: any shell change is high-risk; tests cannot isolate behavior; onboarding cost. Split candidates: shell layout vs sidebar vs menu primitives vs button tokens.

**A-04 — Oversized feature components mixing orchestration, data, and presentation.**
`PatientFormPage.tsx` (1,321) owns zod schema (`:76`), fetch/save/archive orchestration (`:408`), upload batching (`:376`), header config, error-summary focus management, and the entire render tree. `PhotosDocumentsSection.tsx` (887) mixes staging state, compression (`downscaleImage`), upload callbacks, previews, and UI. `LoginCard.tsx` (775) implements four auth modes in one component. `TeamPage.tsx` (770) implements directory, pending/reviewed queues, and destructive actions. These are the main refactor targets; they also concentrate test gaps.

**A-05 — CI and toolchain pinning are inconsistent.**
`.github/workflows/ci.yml` pins Supabase CLI `2.75.0` while the repo uses `config.jsonc` and the local/dev deploy script pins CLI `3.5.0` (`scripts/deploy-edge-functions.sh`). Node is `"22"` and Deno `"v2.x"` (floating). `tests/*.ts` are run with `node --test` (relies on Node type-stripping, default only in recent 22.x) and are **not type-checked** (`tsconfig.app.json` includes only `src`). There is no `test` script in `package.json`. Impact: CI can pass locally and fail in Actions (or vice versa), and test code can rot without type safety. The DB job additionally requires Docker and cannot be verified in this audit environment.

### Medium

**A-06 — Auth/role logic duplicated across App, shell, and pages.**
`App.tsx:138` and `ShellLayout.tsx:141` each compute `isAdminOrAbove`; 19 occurrences of role-string comparisons exist under `src`. Route gating lives inside `App.tsx` (`:140-230`) inside the component that owns session/access state, so the router is rebuilt whenever role or session changes. A single `useClinicAccess()`/`<RequireRole>` helper would centralize policy without changing behavior.

**A-07 — Layout performs feature data access.**
`ShellLayout.tsx:247` calls `searchPatients` for the ⌘K palette inside the layout component, alongside navigation config, scroll restoration, and footer. This couples the frame to the patients feature and means shell rendering can trigger clinical queries. Candidate: move the palette into a feature-owned component/hook.

**A-08 — Duplicated clinical status metadata.**
`DashboardPage.tsx` defines `STATUS_STYLE` while `CalendarViews.tsx` defines `STATUS_META`; both map the same `AppointmentStatus` to labels/colors (13 references total). They have already diverged in shape (style object vs tone/dot classes). Single source should live in `lib` or design tokens.

**A-09 — Repeated page fetch/error/retry boilerplate.**
Ten instances of the "Could not load…/Try again" pattern across pages (`DashboardPage.tsx:336`, `TeamPage.tsx:122`, `SettingsPage.tsx:50`, `PatientsPage`, `CalendarPage`, `ProfilePage`, `PatientFormPage`). Each page reimplements loading state, error banner, retry button, and toast behavior. A shared `useAsyncResource`/`QueryState` would remove duplication — adopt only after tests exist.

**A-10 — Generated types and schema drift are unmanaged.**
`src/types/database.ts` (1,025 lines) is generated but there is no npm script or CI check to regenerate or diff it; 17 migrations (including three post-phase "fix_" migrations) landed today. Refactors that touch schema will drift types silently. Add `supabase gen types typescript` script and a CI drift check.

**A-11 — Local Supabase auth configuration mismatches the dev origin.**
`supabase/config.jsonc:177-181` sets `site_url`/`additional_redirect_urls` to `http://127.0.0.1:3000`, while the Vite app runs at `http://localhost:5173` (docs and CORS examples use 5173). Invite/reset links and redirect allow-lists will misbehave locally. This is configuration drift, not a code defect.

**A-12 — Dead/legacy assets, dependencies, and empty directories.**
Unused: `src/App.css` (184 lines, Vite template), `src/assets/{hero.png,react.svg,vite.svg}`, deps `@fontsource-variable/geist`, `next-themes`, `cn` (no imports found), `src/hooks/use-mobile.ts` (no consumers), empty `src/data/`, empty `supabase/snippets/`. Committed tooling artifacts: `.agents/` (31 vendored skill files), `.impeccable/` (4), `.mcp.json`, `skills-lock.json`, and a second root `deno.lock` beside `supabase/functions/deno.lock`. Impact: refactor noise and ambiguous ownership; not runtime defects.

**A-13 — Bleeding-edge, unpinned runtime/toolchain matrix.**
TypeScript `~7.0.2`, Vite `8`, React Router `8`, React `19.3`, Tailwind `4.3`, local Supabase CLI `3.5.0` vs CI `2.75.0`, Deno floating `v2.x`, Node floating `22`. No `engines` field. Structural refactors will be run through this matrix; pin and document it first.

**A-14 — No React error boundary.**
`main.tsx` renders `<App/>` under `StrictMode` with no boundary; a render-time exception (e.g., malformed generated types + data) blanks the app. Low effort, high resilience return.

### Low

- **A-15 — Two seed systems.** `supabase/seed.sql` (2 demo patients) is the configured seed; `supabase/seed/mock-data.sql` (12 Chennai patients + appointments/visits/treatments) is documented in `docs/MOCK_DATA.md` but not referenced by `config.jsonc` (`seed.sql_paths`). `db reset` therefore produces a different dataset than the docs describe.
- **A-16 — Asset path fragility.** Brand images live under `public/brand assets/` (space in directory) and are referenced via manually percent-encoded URLs (`/brand%20assets/...`) in several components. Renaming breaks image URLs silently.
- **A-17 — Duplicate alias configuration.** `@/*` paths are declared in both `tsconfig.json` and `tsconfig.app.json`.
- **A-18 — Test surface asymmetry.** Backend has strong layered tests (Deno handler tests with adapters, 26 tests; pgTAP 320 lines). Frontend has 20 pure-lib tests and **no component/E2E tests**, so layout/refactor changes have no automated behavioral safety net.

Subjective preferences (not defects): flat `src/lib` and flat `src/pages` are appropriate at this scale; the adapter pattern in `clinic-auth.ts` is a strength, not over-abstraction.

## 6. Representative evidence

**No strict mode** (`tsconfig.app.json`):
```jsonc
"noUnusedLocals": true,
"noUnusedParameters": true,
"erasableSyntaxOnly": true,
"noFallthroughCasesInSwitch": true
// no "strict": true
```

**Auth + routing entangled** (`src/App.tsx`):
```tsx
const isAdminOrAbove = userRole === "super_admin" || userRole === "admin"   // :138
const router = React.useMemo(() => createBrowserRouter([ ... ]),             // :140
  [isAdminOrAbove, session?.user.email, userRole])                           // :225
```

**Layout fetches feature data** (`src/components/layout/ShellLayout.tsx:247`):
```tsx
const { rows } = await searchPatients<QuickPatientResult>({ query: cmdQuery, limit: 12, ... })
```

**Status metadata duplication**: `DashboardPage.tsx` `STATUS_STYLE` (label/bg/fg) vs `CalendarViews.tsx` `STATUS_META` (label/tone/dot) for the same `AppointmentStatus` union.

**Migration history vs repo** (live `list_migrations`):
```
applied: 20261209112429 internal_schema_and_privilege_hardening
repo:    20261209130000 internal_schema_and_privilege_hardening
… same pattern for rbac_identity, clinical_data_integrity, storage_lifecycle,
  internal_google_calendar_sync, column_grants, and all three fix_ migrations
```

**Shell monolith surface**: `dashboard-shell.tsx` exports 29 symbols (shell, sidebar, nav sections, buttons, menus, popovers, confirm dialog, hover highlight) across 1,610 lines.

## 7. Conventions and strengths worth preserving

- **Clean data boundary:** zero `supabase.*` calls outside `src/lib`; pages/components consume typed services and adapters. Keep this invariant during refactor.
- **Adapter-based services** (`clinic-auth.ts:63-216`, `appointments.ts` adapter) make handlers/lib unit-testable with fakes.
- **Generated DB types** wired into the client (`createClient<Database>`), so query shapes are checked once types are current.
- **Backend architecture is mature:** non-exposed `internal` schema; RLS predicates in `internal`; column-level INSERT/UPDATE grants; `clinic_members` as the single authoritative role/status source (`users.role` dropped in migration 20261209140000); append-only audit log and visit revisions; transactional staff RPCs; outbox worker with lease fencing and revision guards; single CORS/auth/logging shared module; pinned Deno imports.
- **Verification culture:** 20 frontend lib tests, 26 Deno tests, pgTAP schema/RLS suite, three CI jobs, documented security audit with advisor exemptions (`docs/SECURITY_AUDIT.md`).
- **Design system is documented and enforced** (`DESIGN.md`, editorial tokens/utilities in `index.css`, local primitives), so UI refactors have a contract.
- **Docs are current and actionable** (`docs/DATABASE.md`, `SECURITY.md`, `EDGE_FUNCTIONS.md`, `MOCK_DATA.md`, `GOOGLE_CALENDAR.md`).

## 8. Constraints, risks, and prerequisites for a structural refactor

1. **Repair migration history before touching schema** (A-01). Establish the canonical applied version list; rename repo files to applied versions (`supabase migration list --linked`) or start a new baseline. Never run `db push` until reconciled.
2. **Deployed Edge Functions are a live contract.** Functions are at v4/v6 and now call the new public RPC wrappers (`provision_staff_tx`, `claim_google_calendar_sync_jobs`, `create_google_calendar_oauth_state`, …). Any shared-module refactor requires redeploy plus preflight/behavior verification; entrypoint paths show deployment from this workspace, but no content-hash comparison was performed.
3. **Generated types must be regenerated after schema changes**, and CI should diff them; otherwise UI/RPC typing silently degrades.
4. **Test safety net is asymmetric.** Add component/integration tests (and a `test` script + coverage) before extracting pages/shell; backend changes are guarded by Deno + pgTAP tests.
5. **Toolchain pinning is a prerequisite**, not a cleanup: reconcile Supabase CLI 2.75 vs 3.5, pin Node/Deno, and add `engines`; type-check tests in CI.
6. **Single-clinic invariants live in the database** (single clinic id, super-admin lifecycle, transactional RPCs, column grants). UI refactors must not bypass RPC contracts; RLS/grants are the source of truth, not UI role checks.
7. **Local auth config must be aligned to 5173** before auth-flow refactors, or redirect bugs will be misdiagnosed as code regressions.
8. **Design system is committed**: preserve `DESIGN.md` semantics (editorial world, tokens, patient-form pink register) during UI restructuring; visual regressions have no automated coverage.
9. **Repo hygiene is part of the refactor**: decide whether `.agents/`, `.impeccable/`, `.mcp.json`, and lockfiles are product artifacts; remove dead assets/deps and the empty `src/data/`.

## Verification performed

`node --test tests/*.test.ts` → 20 passed; `deno task test` (from `supabase/functions`) → 26 passed; import graph → 0 cycles; live `list_migrations`/catalog queries read-only; CI/config inspected. Frontend `tsc -b` and `vite build` were not re-run in this pass because no source was modified.
