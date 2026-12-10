# Frontend Architecture (authoritative)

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
| `dashboard` | Dashboard page and snapshot API | Lazy route page |
| `team` | Directory, access requests, provisioning, membership transactions and the team UI workflow | `submitAccessRequest` and the lazy route page |
| `profile` | Profile reads and writes, signed avatar URLs, avatar storage and rollback | Lazy route page |
| `settings` | Google Calendar status via Data API RPC, OAuth start and disconnection via Edge Functions | Lazy route page |
| `shared` | `ui/primitives`, `ui/composites`, `ui/shell` (+ header context/hooks), `lib` (incl. `email`), `styles`, `config` | entire shared surface (no feature imports) |
| `infrastructure` | Typed Supabase client, generated database types and shared Edge Function invocation | Infrastructure and feature APIs |

## Authentication and routing

`App.tsx` composes the router and providers. `app/router.tsx` creates the browser router once. Guards read `useAuth()` when a route renders, so role and session changes preserve router history. Protected route elements are lazy. The invitation route can verify an invitation before a session exists. The OAuth callback for settings clears its result parameter with router navigation.

`AuthProvider` accepts Supabase auth events and resolves clinic access through `current_clinic_access()`. The auth-event callback schedules database work outside the Supabase callback. The provider ties access and login-activity requests to the event's token and discards responses invalidated by newer events, logout or unmount. Same-user focus and token refreshes recheck an already verified identity in the background. A new identity cannot inherit the prior role or mounted workspace.

Route guards, shell navigation and action workflows use the capability model in `features/auth/model/capabilities.ts`. Membership actions also check the target role, account status and whether the target is the caller. Clinical file deletion checks ownership for staged files. RLS, grants, RPCs and Edge Function checks enforce authorization at the backend. See [Phase 6](../PHASE_06_REPORT.md) for the transition and capability matrices.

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
| 6 | Authentication, authorization and team management | Complete; [report](../PHASE_06_REPORT.md) |
| 6.1 | Administrative transaction protocol and concurrency verification | Complete; reviewed in PR #1 |
| 6.2 | Fail-closed test environment guard and isolated test build artifacts | Complete; reviewed in PR #1 |
| 7 | Patient, clinical-record, treatment and file ownership; patient form and file-section decomposition; palette ownership | Complete; [report](../PHASE_07_REPORT.md) |
| 7.1 | Transactional patient save, optimistic concurrency control and file lifecycle | Complete; [report](../PHASE_07_1_REPORT.md) |
| 8 | Appointments, calendar and dashboard architecture | Complete; [report](../PHASE_08_REPORT.md) |
| 8.1 | Scheduling concurrency, async state and timezone correctness | Complete; reviewed in PR #3 |
| 8.2 | Status model consolidation, dashboard metrics and Google Calendar sync verification | Complete; reviewed in PR #3 |

Production rollout of the Phase 6.1 migration and Edge Functions is a separate decision. It requires staging compatibility verification and explicit approval; no phase in this repository deploys to production.

## Known follow-ups

- Patient files are inserted as `finalized` through the database default. `finalize_patient_file` and the staged lifecycle are exposed by the file API but are not used by the upload flow, so ownership-scoped deletion of staged uploads is currently unreachable from the UI.
- File deletion is metadata-RPC first and Storage cleanup second. A Storage cleanup failure leaves an unreferenced object; there is no reconciliation job. See the security model's residual risks.
- `LoginCard` and `TeamPage` keep their existing decomposition from earlier phases; Phase 7 covered the patient, clinical, treatment and file surfaces.
- The residual security risks that no suite can prove — hosted Auth compatibility, invitation delivery, historical approval consistency and authorization revalidation — are recorded in [the security model](SECURITY.md#residual-risks).

## Phase 7.1: Transactional Patient Save and Conflict Resolution

Phase 7.1 replaced the frontend composite patient save with a single transactional RPC (`save_patient_tx`) that atomically persists patient data and treatments. The implementation uses optimistic concurrency control (OCC) via revision numbers to detect and resolve concurrent edits.

### Transactional Save

The `save_patient_tx` RPC accepts:
- `p_operation_id`: UUID for idempotent retries
- `p_input`: JSONB patient data
- `p_patient_id`: UUID (null for create)
- `p_expected_revision`: BIGINT (null for create)
- `p_treatments`: JSONB array of treatments

The RPC returns a typed outcome:
- `ok`: Save succeeded, returns patient ID and new revision
- `conflict`: Expected revision doesn't match current revision, returns current snapshot
- `op_conflict`: OP number already exists, returns existing owner
- `validation`: Input validation failed, returns field and message
- `forbidden`: Permission denied (e.g., staff changing OP number, editing archived patient)
- `operation_conflict`: Same operation ID with different payload (idempotency violation)
- `not_found`: Patient ID doesn't exist

Operation ID tracking ensures idempotent retries: replaying the same operation ID with the same payload returns the original outcome without re-executing. A different payload with the same operation ID is rejected.

### Three-Way Conflict Resolution

When a save returns a `conflict` outcome, the frontend performs three-way conflict resolution:

1. **Original record**: Patient data as loaded when the form opened
2. **Current record**: Patient data as it exists in the database (after another user's save)
3. **Local edits**: User's unsaved changes in the form

The `useConflictResolution` hook (`src/features/patients/hooks/useConflictResolution.ts`) computes field-level conflicts:
- If only the database changed a field: use the database value
- If only the user changed a field: keep the user's value
- If both changed the field to different values: mark as conflicting, require explicit resolution

The `ConflictResolutionDialog` component (`src/features/patients/components/ConflictResolutionDialog.tsx`) displays conflicts and allows resolution:
- Field-by-field resolution (keep mine / keep theirs)
- Bulk resolution (keep all mine / keep all theirs)

After resolution, the form is updated with resolved values, the revision is updated to the current database revision, and the save is retried.

### File Upload Lifecycle

Phase 7.1 also introduced a phase-based file upload lifecycle:
- `pending`: Local file, not yet reserved
- `reserved`: Database row created with operation ID, storage slot reserved
- `uploaded`: Object uploaded to Storage
- `staged`: Object existence verified, metadata updated
- `finalized`: File marked as finalized, ready for clinical use

Each phase transition is idempotent and can be retried from the last committed phase. The `reserve_patient_file`, `mark_patient_file_staged`, and `finalize_patient_file` RPCs enforce ownership and authorization.

### File Deletion and Reconciliation

File deletion is a durable operation:
1. `request_patient_file_deletion` marks the file as `deletion_pending`
2. `claim_patient_file_deletion_jobs` (worker RPC) claims deletion jobs with lease fencing
3. Edge Function worker removes the Storage object
4. `complete_patient_file_deletion` removes the metadata row

The reconciliation worker (`patient-file-reconciliation` Edge Function) identifies orphaned files:
- Expired reservations (reserved but never uploaded)
- Missing metadata (Storage objects without database rows)
- Orphaned objects (files that should have been deleted)

Reconciliation enqueues durable deletion jobs for orphaned objects. Reports are privacy-safe (UUIDs only, no patient data).

### Operational Observability and Diagnostics (Phase 9.4)

Background workers (`google-calendar-worker`, `patient-file-cleanup`, `patient-file-reconciliation`) and `pg_cron` schedulers propagate `x-request-id` correlation IDs across scheduler, HTTP, and RPC boundaries. Disposable operational telemetry is stored in `internal.worker_telemetry` (separate from clinical `internal.audit_logs`, with 30-day / 50,000-row retention), and clinic administrators can inspect queue health, expired leases, terminal failures, Vault readiness, and active alerts via the read-only `operational-diagnostics` Edge Function (`public.get_operational_diagnostics`).
