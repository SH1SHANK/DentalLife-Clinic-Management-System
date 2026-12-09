# Phase 7 — Patient Management, Clinical Records, Treatments & Files

> Baseline: `7a72740` on `codex/phase-06-auth` (Phase 6, 6.1 and 6.2 approved; CI green).
> Work branch: `codex/phase-07-patient-clinical`.
> All verification below ran against an isolated loopback Supabase stack (`hms-phase-07`); the linked hosted project was never contacted.

## 1. Scope and method

The audit traced the complete patient, clinical-record, treatment and patient-file surfaces: component responsibilities, state ownership, API calls, validation, mutations and dependencies. It exercised patient creation/editing/archiving/restoration, visit completion and amendment, treatment sessions and status transitions, and the file lifecycle (selection → staging → upload → finalization → preview → archive/deletion).

Regression tests were added before restructuring the sensitive workflows. The restructure then split mixed-domain modules, decomposed the two oversized components, moved the patient search palette out of the shell, and repaired defects found during extraction.

## 2. Before/after architecture

### Component and module metrics

| Unit | Before | After |
| --- | --- | --- |
| `patients/pages/PatientFormPage.tsx` | 1,331 lines, orchestration + schema + 3 cards + footer + dialogs | 514 lines; composes 3 sections, header/footer, 6 workflow hooks, 4 confirm dialogs |
| `patient-files/components/PhotosDocumentsSection.tsx` | 887 lines; staging, compression, uploads, previews, deletion, dialogs | 318 lines; composes 5 focused components + 2 hooks + 5 model modules |
| `patients/api/patient-record.ts` | 546 lines, mixed patient/treatment/file/visit domain | removed; replaced by four owned APIs (251 + 171 + 181 + 319 lines) |
| `clinical-records/model/clinic.ts` | 89 lines of unrelated constants/helpers | removed; vocabulary redistributed to its owners |
| Frontend import graph | 116 files, 396 internal imports, 0 cycles | 154 files, 504 internal imports, 0 cycles, 0 unresolved |

### Feature layout after Phase 7

```
src/features/patients/
  api/{patients,patient-search}
  model/{patient-form,demographics}
  hooks/{usePatientRecord,usePatientForm,useOpNumberAvailability,useUnsavedChanges,useNetworkStatus,useKeyboardOffset}
  components/{PatientIdentitySection,PatientContactSection,PatientClinicalSection,
              PatientFormAlerts,PatientFormFooter,PatientHeaderActions,PatientCommandPalette,
              DateInputWithPicker,InternationalPhoneInput}
  pages/{PatientsPage,PatientFormPage}
src/features/clinical-records/
  api/visits                     # visit reads, completion RPC, amendment RPC, revisions
src/features/treatments/
  api/treatments                 # plans, sessions, status transitions
  model/{treatment-types,treatment-draft}
  hooks/useTreatmentDraft
  components/TreatmentDoneSection
src/features/patient-files/
  api/patient-files              # metadata, upload/finalize, delete/archive, signed URLs
  model/{file-rules,staged-file,preview,saved-file,format,image-processing}
  hooks/{useStagedPatientFiles,useSignedFileUrl}
  components/{PhotosDocumentsSection,SavedPatientFileRow,StagedPatientFileRow,
              FilePreviewDialog,UploadChoiceDialog}
src/shared/lib/email.ts          # isValidEmail moved out of clinical-records
```

All four features expose one deliberate `index.ts`. Cross-feature calls go through that surface only; the boundary checker confirms zero cycles and zero unresolved imports.

## 3. Domain ownership and API migration

| Old symbol (owner) | New owner | Notes |
| --- | --- | --- |
| `loadPatientRecord`, `savePatientRecord`, `archivePatientRecord`, `checkOpAvailability` (`patient-record`) | `patients/api/patients` | `loadPatient`, `savePatient`, `archivePatient`, `restorePatient`, `checkOpAvailability`; adapter gained `fetchPatient`/`setArchived` |
| `fetchPatientBundle` visits query | `clinical-records/api/visits` | `loadPatientVisits` |
| `recordTreatments` | `treatments/api/treatments` | `recordTreatmentDraft`, `buildTreatmentRows`, `listPatientTreatments`, `updateTreatmentStatus`, `listTreatmentSessions`, `recordTreatmentSession` |
| `uploadPatientFileBatch`, `deletePatientFile`, `getPatientFileUrl` | `patient-files/api/patient-files` | plus `loadPatientFiles`, `finalizePatientFile`, `archivePatientFile`; adapter split into metadata and storage steps |
| `downscaleImage` (`clinical-records/model/clinic`) | `patient-files/model/image-processing` | unchanged behaviour |
| `BLOOD_GROUPS`, `SEX_OPTIONS` | `patients/model/demographics` | |
| `TREATMENT_TYPES`, `TreatmentType` | `treatments/model/treatment-types` | |
| `isValidEmail` | `shared/lib/email` | used by patients, appointments and team |
| Shell ⌘K palette fetch (`ShellLayout`) | `patients/components/PatientCommandPalette` | A-07 resolved |

Every new API keeps the previous contract shape: a typed adapter interface, a `supabase*Adapter` default, an optional adapter parameter for tests, generated `Database` types, the same RPC names/arguments, and the existing error semantics (`throw new Error(message)` for reads/writes, result unions for OP conflicts, records for file deletion).

New RPC wrappers preserve atomicity and were not re-implemented in the client: `complete_appointment_with_visit` (appointment completion + visit creation in one transaction) and `amend_visit` (revision snapshot + update + audit). Treatment status legality remains a database trigger; `updateTreatmentStatus` surfaces its error instead of duplicating the state machine.

## 4. Patient form architecture

- **One form-state owner.** `usePatientForm` owns react-hook-form values, the registration date, phone-country selection and OP-number availability. The record is copied into the form exactly once per patient identity (`id:created_at`); a background file refresh cannot overwrite edits.
- **Record loading.** `usePatientRecord` loads patient, visit summaries and signed file metadata in parallel. It owns loading/error state and a `reload`/`refreshFiles` split. Refreshing files no longer resets the form (the old retry-upload path reloaded the whole record and discarded edits).
- **OP-number availability.** `useOpNumberAvailability` resolves conflicts on blur with a request-id guard, so a slow earlier check cannot overwrite a newer answer. `savePatient` re-resolves a concurrent unique-index violation into the same field conflict.
- **Unsaved changes.** `useUnsavedChanges` shares one allow-leave latch between the `beforeunload` prompt and the router blocker. Dirty state now includes the registration date, which previously changed without warning.
- **Duplicate submissions.** A synchronous submit latch prevents a second Enter/click from inserting treatments or files twice.
- **Treatments.** `useTreatmentDraft` is the single draft owner; `TreatmentDoneSection` is controlled, removing the previous ref + boolean + reset-key duplication and the set-state reset effect.
- **Presentation.** The three cards, footer, header actions and alerts are separate components. Markup, labels, `aria-*` wiring, DOM ids, layout classes and the patient-form scope are unchanged.

**Defect fixed during extraction.** The form set a display `name` on seven inputs (`patient_full_name`, `patient_op_number`, …). react-hook-form resolves fields from `event.target.name`, so those fields were never registered and every create/edit submit failed validation. The overrides were removed; the field behaviour now matches the visible design. This was a pre-existing A-04 defect that the Phase 6 test surface did not cover.

## 5. Clinical record integrity

```
appointment (scheduled)
  └─ complete_appointment_with_visit()  ── atomic: status=completed + visit row (finalized)
visit (finalized)
  ├─ direct UPDATE                       ── refused by trigger (insufficient_privilege)
  └─ amend_visit(reason, fields)         ── snapshot → visit_revisions(revision_number)
                                            + update + audit(visit_amended)
```

- Finalized visits are immutable to direct writes; only `amend_visit` mutates them, and it requires an active membership, a reason of at least three characters, and an existing visit locked `FOR UPDATE`.
- Each amendment appends a revision with the previous clinical fields, monotonic `revision_number`, the reason and the acting user. Revisions are read-only to clients (select grant only).
- Relationships are enforced by composite foreign keys: `visits (appointment_id, patient_id)`, `treatments (visit_id, patient_id)`, `treatment_sessions (treatment_id, patient_id)` and `(visit_id, patient_id)`, and `patient_files (visit_id, patient_id)`. A session cannot cross patients.
- No hard deletion path for clinical history was added.

## 6. Treatment model

- `TreatmentDoneSection` presents the vocabulary; `treatments/api/treatments` owns rows, sessions and transitions.
- Legal transitions (`planned`/`in_progress` → `completed`, never back) and `completed_at` consistency are enforced by `internal.enforce_treatment_invariants()`. The client calls the table under its column grants and surfaces the database error; it does not carry a second transition table.
- `treatment_sessions` records multi-visit progress with the patient linkage enforced by the composite keys.
- Historical rows are never updated in place by the patient form; a save only appends completed treatment rows, as before.

## 7. Patient file lifecycle

```
select → validate → stage → upload → (finalize) → preview → archive/delete
         15 MB, ≤20     object URL   storage object   DB default    signed URL  RPC-first
         image/PDF      (blob)       then metadata    'finalized'   path-bound
```

- **Validation/staging.** `model/staged-file.ts` validates count/size/type, downscales images (1600 px, JPEG ~0.8) and creates preview object URLs. PDFs pass through.
- **Staging ownership.** `useStagedPatientFiles` owns the staged list and object-URL lifecycle: removal revokes the URL, Undo recreates it from the retained blob, upload success revokes it, unmount revokes the rest. The staging function's caller revokes prepared URLs if the component unmounts mid-compression.
- **Upload.** Storage object first, then metadata; a metadata failure removes the just-uploaded object (compensating rollback retained). Batch concurrency is 3 with per-file progress and failure isolation.
- **Finalization.** Rows are inserted as `finalized` through the database default. `finalize_patient_file` is wrapped and tested but the upload flow does not call it; changing that would change staged-file ownership semantics, so it is recorded rather than changed.
- **Preview.** `useSignedFileUrl` binds a signed URL to its storage path and drops results after unmount or path change, so a late signature can never render against another file. PDFs open in a new tab with a delayed revoke.
- **Deletion ordering (changed).** The lifecycle RPC now runs **before** Storage:
  1. `delete_own_unfinalized_patient_file` / `delete_patient_file_admin` authorizes, audits and deletes the metadata row, returning the authoritative `storage_path`.
  2. The client removes that object from `patient-files`.

  Previously Storage was deleted first, so an unauthorized or illegal delete destroyed the object and left a metadata row that could never render. Now an unauthorized delete touches nothing, and a committed delete cannot leave a dangling record. A Storage cleanup failure after step 1 returns `{ ok: true, warning }`, which the UI surfaces; it leaves an unreferenced object (recorded as a residual risk, no reconciliation job exists).
- **Archive.** `archive_patient_file` remains admin-only; archived rows are hidden from non-admins by RLS. `delete_patient_file_admin` remains admin-only.

## 8. Patient search (A-07)

The shell no longer imports the patients query layer. `PatientCommandPalette` owns the query, debounce, request lifecycle, empty/error states and navigation. Results are keyed by the query that produced them, so changing the query makes the previous rows unrenderable before the new request resolves; a request id drops out-of-order responses. The empty query still lists the most recently updated active patients, and archived patients remain excluded by `searchPatients`. The shell keeps only the ⌘K affordance and the visibility state.

## 9. Authorization and privacy

- Capabilities come from the Phase 6 model: `patients.manage` for the form route, `patients.change_op_number` for the OP field, `patient-files.delete_own_staged` / `patient-files.delete_saved` for file rows.
- Backend remains authoritative and was verified through real operations (see §11): a staff token is refused when changing an OP number (trigger), when calling `delete_patient_file_admin` (RPC), and when reading an archived file (RLS); an admin token succeeds for the OP change and archival.
- Patient information stays out of logs, analytics, error surfaces and fixtures. Tests use synthetic records only and clean them up; the suite fails closed against non-loopback endpoints.
- Phase 6.2 isolation is unchanged: the browser build reads only `tests/e2e/env`, writes only `.playwright-build`, and every test surface refuses hosted Supabase endpoints.

## 10. Findings

| # | Finding | Severity | Resolution |
| --- | --- | --- | --- |
| F1 | Display `name` overrides prevented react-hook-form from registering seven fields; patient create/edit always failed validation | High | Fixed in the extracted sections |
| F2 | File deletion removed the Storage object before the RPC authorized the delete; a refused delete destroyed the file and left a dangling row | High | Delete is RPC-first; the RPC returns the authoritative path |
| F3 | Retrying a failed staged upload reloaded the whole record and wiped unsaved form edits | High | Retry refreshes files only |
| F4 | Staged preview object URLs leaked on remove; Undo would have pointed at a revoked URL | Medium | Revoke on remove, recreate from the blob on Undo |
| F5 | Async staging could update state and leak URLs after unmount | Medium | Mount guard revokes abandoned previews |
| F6 | A double submit could insert treatments and files twice | Medium | Synchronous submit latch |
| F7 | OP availability and search results could be overwritten by stale responses | Medium | Request-id guards; query-keyed results |
| F8 | Registration-date edits were not part of dirty tracking | Low | Included in unsaved-change detection |
| F9 | Uploaded files are recorded `finalized`; the staged→finalize lifecycle is unused by the upload flow | Low | Documented; changing it would alter permissions |
| F10 | No reconciliation for Storage objects orphaned by a cleanup failure | Low | Documented residual risk |
| F11 | A patient save is three client-orchestrated writes with no cross-domain transaction | Low | Documented; each write is independently safe and reported |

No backend integrity defect required a migration. No RLS, grant, RPC or Storage policy was changed.

## 11. Test coverage and verification

### Suites added or updated

| Suite | Coverage |
| --- | --- |
| `patients/api/patients.test.ts` | OP conflict short-circuit, concurrent unique-violation re-resolution, unrelated write rethrow, payload normalization, registration date, archive/restore |
| `clinical-records/api/visits.test.ts` | Reason validation, amendment payload, completion intent, visit/revision reads |
| `treatments/api/treatments.test.ts` | Row building (incl. Other), no-op draft, completed rows, transition error surfacing, session linkage |
| `patient-files/api/patient-files.test.ts` | Delete ordering, unauthorized delete never touches Storage, orphaned-cleanup warning, batch success/failure, signed URLs |
| `patient-files/hooks/useStagedPatientFiles.test.tsx` | Revoke on remove, recreate on restore, uploaded/failed progress, unmount cleanup |
| `patient-files/hooks/useSignedFileUrl.test.tsx` | Path binding, stale-response drop, post-unmount drop, empty path |
| `tests/component/patient-command-palette.test.tsx` | Empty-query recents, immediate stale-row removal, error surfacing, navigation |
| `tests/integration/patient-record.test.tsx` | Load, OP conflict on blur, duplicate-OP submit block, create + navigation, unsaved-change warning, archive, restore |
| `tests/e2e/patient-clinical-records.spec.ts` | Real backend: create + duplicate OP, archive/restore, OP authorization, visit finalization/immutability/amendments, treatment sessions/transitions, file upload/permissions/archive, palette search |

The previous `patient-record.test.ts` was replaced by the split suites; the `PhotosDocumentsSection` test was updated to the controller-based interface. All prior assertions and visual baselines are preserved.

### Verification evidence (local, isolated stack)

| Command | Result |
| --- | --- |
| `npm run lint` | 0 errors, 16 warnings — all in files unchanged by this phase (baseline parity) |
| `npm run arch:check` | 154 files, 504 imports, 0 cycles, 0 unresolved |
| `npm run typecheck` (`strict`) | clean |
| `npm run build` | success |
| `npm run test:coverage` | 27 files, 156 tests passed; 54.5% stmts / 47.39% branches / 54.68% funcs / 57.4% lines |
| `cd supabase/functions && deno task test` | 26 passed |
| `supabase test db --stack hms-phase-07 supabase/tests` | 3 files, 92 tests, PASS |
| `supabase gen types --stack hms-phase-07` vs committed types | 0-line diff (no schema drift) |
| `npx playwright test` (full suite) | 16 passed (9 prior auth/visual + 7 Phase 7), including visual baselines |
| `./scripts/test-administrative-concurrency.sh` | 76 passed |
| `./scripts/test-auth-ban-compatibility.sh` | 20 passed |

## 12. Commits and CI

| Commit | Subject |
| --- | --- |
| `52676a2` | `refactor(patient-records): split mixed-domain APIs and decompose the patient and file workflows` |
| `a6b8f95` | `test(patient-records): cover lifecycle, clinical integrity and file permissions` |
| `a759698` | `test(patient-records): verify OP-number authorization against the trigger` |
| `cb12be3` | `docs(phase-07): record ownership, lifecycle contracts and verification` |
| `e6750d5` | `docs(phase-07): refresh the agent ownership guidance` |
| this commit | `docs(phase-07): record the passing CI run` |

Remote CI (GitHub Actions, PR #2) passed all three jobs:

| Job | Result | Duration |
| --- | --- | --- |
| Frontend Lint, Typecheck, Build & Tests | pass | 41s |
| Edge Functions Check & Deno Tests | pass | 9s |
| Supabase Migrations, pgTAP, Concurrency, Type Drift & Playwright E2E | pass | 2m 5s |

The commits after the verified code change are documentation-only. No migration or Edge Function was deployed, and no production data was modified.

## 13. Remaining risks and follow-ups

- No reconciliation job for Storage objects orphaned by a failed cleanup; add a maintenance task using the Storage API.
- The staged → `finalize_patient_file` lifecycle is unused by the upload flow; adopting it changes ownership-scoped deletion and needs a deliberate decision.
- Patient saves span three owners without a cross-domain transaction; a patient-save RPC would need a migration and security review.
- Optimistic concurrency for patient edits is not implemented; the database triggers protect invariants, but a concurrent edit wins by last write.
- `DashboardPage`, `CalendarViews`, `LoginCard` and `TeamPage` retain their earlier decomposition; Phase 7 covered the patient, clinical, treatment and file surfaces.
- A-02 is already satisfied (`strict` is enabled in `tsconfig.base.json`); the audit text predates that change.
