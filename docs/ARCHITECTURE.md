# DentalLife architecture

Feature-first modular monolith. Dependencies point inward; boundaries are enforced by `scripts/check-arch-boundaries.mjs` in `npm run arch:check` and CI.

## Layers

| Layer | Path | May import |
| --- | --- | --- |
| Application | `src/app/**`, `src/main.tsx` (root) | app, feature public `index.ts` or feature `pages/*`, shared |
| Features | `src/features/<feature>/**` | own feature internals, other features' `index.ts` only, shared, infrastructure (`api/*` only) |
| Shared | `src/shared/**` | shared only (`ui/primitives` & `ui/composites` may not import `ui/shell`) |
| Infrastructure | `src/infrastructure/**` | infrastructure, shared |

Additional rules: no circular dependencies, no unresolved internal imports, and direct `@supabase/supabase-js` / `infrastructure` imports are restricted to `src/infrastructure/**` and `src/features/*/api/**` (prohibited in `app`, `shared`, `pages`, `components`, `hooks`, and `model`). Application routes remain lazy per page.

## Ownership and public APIs

| Owner | Contains | Public API (`index.ts`) |
| --- | --- | --- |
| `app` | Provider composition, a module-scoped router, authentication and capability guards, the shell and route error boundaries | Application entry points |
| `auth` | Session, clinic access, credentials, recovery, account setup, `AuthProvider` and the capability model | Provider, typed `useAuth`, guard views, credential changes and capability types |
| `patients` | `api/{patient-search,patients}`, demographic/form model, workflow hooks (record load, form state, OP availability, unsaved changes), identity/contact/clinical form sections, header/footer, and the patient command palette | pages imported by app; `searchPatients`, `PatientCommandPalette`, `DateInputWithPicker`, patient lifecycle API and types |
| `appointments` | `api/appointments`, `components/{AppointmentDialog,CalendarViews}`, `pages/CalendarPage` | `supabaseAppointmentAdapter`, appointment types |
| `clinical-records` | `api/visits` (visit reads, `complete_appointment_with_visit`, `amend_visit`, revision history) | visit/amendment API and types |
| `treatments` | `api/treatments`, `model/{treatment-types,treatment-draft}`, `hooks/useTreatmentDraft`, `components/TreatmentDoneSection` | treatment/session API, draft controller, `TreatmentDoneSection`, vocabulary |
| `patient-files` | `api/patient-files`, file/staging/preview model, staged-file and signed-URL hooks, file rows/preview/upload-choice components | `PhotosDocumentsSection`, staged-file controller, file API and types |
| `dashboard` | Appointment and patient summaries via RLS-filtered queries | Lazy route page |
| `team` | Staff directory, access requests, invitations and role changes | `submitAccessRequest` and the lazy route page |
| `profile` | Staff profile, preferences and private avatar | Lazy route page |
| `settings` | Google account connection for appointment invitations | Lazy route page |
| `shared` | `ui/primitives`, `ui/composites`, `ui/shell` (+ header context/hooks), `lib` (incl. `email`), `styles`, `config` | entire shared surface (no feature imports) |
| `infrastructure` | Typed Supabase client, generated database types and shared Edge Function invocation | Infrastructure and feature APIs |

## Authentication and routing

`App.tsx` composes the router and providers. `app/router.tsx` creates the browser router once. Guards read `useAuth()` when a route renders, so role and session changes preserve router history. Protected route elements are lazy. The invitation route can verify an invitation before a session exists. The OAuth callback for settings clears its result parameter with router navigation.

`AuthProvider` resolves the authenticated identity with `current_staff_access()`. Only an active `staff` record grants workspace access. Supabase Auth owns credentials; JWT profile metadata cannot grant a role. Query keys include the user and role. Changing identity clears the in-memory cache.

Route guards and shell navigation use `features/auth/model/capabilities.ts` for presentation. PostgreSQL RLS, column grants and privileged transactions enforce permissions independently. Edge Functions verify the caller with Auth and query their active staff row under RLS before using server credentials.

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

The checker is regression-tested in `tests/integration/architecture.test.ts` with positive and negative fixtures for every enforced rule. CI runs `npm run arch:check` in the frontend job.

Test isolation is enforced separately by `tests/guard/test-environment.ts`, which refuses any non-loopback Supabase endpoint before a test runs. See [the security model](SECURITY.md#test-environment-isolation).

## Roadmap

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Engineering foundation and migration reconciliation | Complete |
| 2 | Repository hygiene and cleanup | Complete |
| 3 | Testing infrastructure and application resilience | Complete |
| 4 | Design system consolidation and shell decomposition | Complete |
| 5 | Feature-first architecture and dependency boundaries | Complete |
| 6 | Authentication, authorization and team management | Complete; report (not retained) |
| 6.1 | Administrative transaction protocol and concurrency verification | Complete; reviewed in PR #1 |
| 6.2 | Fail-closed test environment guard and isolated test build artifacts | Complete; reviewed in PR #1 |
| 7 | Patient, clinical-record, treatment and file ownership; patient form and file-section decomposition; palette ownership | Complete; report (not retained) |
| 7.1 | Transactional patient save, optimistic concurrency control and file lifecycle | Complete; report (not retained) |
| 8 | Appointments, calendar and dashboard architecture | Complete; report (not retained) |
| 8.1 | Scheduling concurrency, async state and timezone correctness | Complete; reviewed in PR #3 |
| 8.2 | Status model consolidation, dashboard metrics and Google Calendar sync verification | Complete; reviewed in PR #3 |
| 12 | Single staff identity, transactional clinical saves, direct invitations and private R2 files | [Implementation and cutover](archive/PHASE_12_REPORT.md); rollout requires approval |
| 12.1 | Hardening: local from-scratch migration replay, invitation/file lifecycle polish, upload cancellation | Complete (implementation); [report](archive/PHASE_12_1_REPORT.md); rollout requires approval |
| 12.2 | Integration finalization: production deploy to Cloudflare Pages, Tremor palette, fixed Google connection (secret-only credential; OAuth tables/callback retired) | Complete; [report](archive/PHASE_12_2_REPORT.md) |
| 13.1 | UI primitive engineering: Tremor primitives tokenized to the DentalLife semantic palette/elevation/motion system | Complete (foundation batch); [report](archive/PHASE_13_1_REPORT.md) |
| 13.2 | Visual identity & material refinement: canvas/nav/content tonal hierarchy, strengthened elevation, floating header, token cleanup | Complete; [report](archive/PHASE_13_2_REPORT.md); deployed to Pages production |
| 13.3 | Motion & interaction engineering: Motion springs, shared selection indicators, drawer drag, route fades, figure count-ups, reduced-motion policy | Complete; [report](archive/PHASE_13_3_REPORT.md); deployed to Pages production |
| 13.4 | Shell & navigation engineering: generalized scroll restoration, shortcut set, intent prefetch, state persistence, skip link, mobile pill, header hygiene | Complete; [report](archive/PHASE_13_4_REPORT.md); deployed to Pages production |
| 13.4.1 | Core workspace redesign: header-shadow correction, compact patients directory, clinical-first patient record, adaptive dashboard | Complete; [report](archive/PHASE_13_4_1_REPORT.md); deployed to Pages production |
| 13.5 | Command palette & productivity: ranked patient/appointment search, contextual commands, session recents, no double-filtering | Complete; [report](archive/PHASE_13_5_REPORT.md); deployed to Pages production |
| 13.6 | Daily Clinical Operations Workspace: Overview → Today, dominant today's-appointments surface with contextual actions, conditional needs-attention, upcoming by date, session recents | Complete (core); [report](archive/PHASE_13_6_REPORT.md); not yet deployed |
| 13.7 | Appointment lifecycle & Calendar engineering: Start/Record/View visit, complete-without-visit, book again/reschedule, truthful invitation states | Complete (core); [report](archive/PHASE_13_6_REPORT.md); not yet deployed |
| 13.8 | Patient registration, consultation & treatment workflows: dedicated consultation dialog, walk-in visits via `create_visit` RPC, new-patient → consultation handoff | Core complete; [report](archive/PHASE_13_6_REPORT.md); not yet deployed |
| 13.6.1 | Today workspace visual refinement: canvas/panel composition, compact Quick Actions, restrained Needs attention, tight appointment rows with overflow actions, Recent Patients, accent-line removal | Complete; [report](archive/PHASE_13_6_1_REPORT.md); not yet deployed |
| 13.6.2 | Clinical integrity & operational hardening: RPC-only appointment writes (direct grants revoked), backup tooling + runbook, minimal release CI, CSP report-only, clean-commit release procedure | Complete except operator-blocked backup activation/restore demo; [report](archive/PHASE_13_6_2_REPORT.md); not yet deployed |
| 12.3 | Patient record view (history page at `/patients/:id`, form at `/edit`) and password-at-request staff access (public Edge function creates the pre-confirmed account) | Complete; [report](archive/PHASE_12_3_REPORT.md); deployed to Pages production |

## Single-clinic backend

- Use the Supabase Data API for ordinary reads and writes. `internal` stays outside PostgREST. [Database contracts](DATABASE.md) describe the transactions.
- `save_patient_tx` commits patient data and treatments together. A stable operation ID handles retries; a revision conflict returns the current record for three-way comparison. Uploads start separately after the patient exists.
- PostgreSQL owns the schedule, including non-overlap constraints. Google failures change [invitation status](GOOGLE_CALENDAR.md), not the booking.
- [Edge Functions](EDGE_FUNCTIONS.md) handle Auth invitations, OAuth, Google notifications and private R2 operations. The browser never receives server credentials. No polling, queues or worker telemetry.
- The service worker caches only the static shell. Clinical responses and signed links must not enter persistent browser caches.
