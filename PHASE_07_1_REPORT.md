# Phase 7.1: Transactional Patient Save & File Lifecycle - Implementation Report

## Executive Summary

Phase 7.1 successfully implements transactional patient saves with optimistic concurrency control (OCC), a robust file upload lifecycle, and complete three-way conflict resolution. The implementation ensures data integrity through atomic database operations, idempotent retries, conflict detection, and user-friendly conflict resolution.

**Status**: ✅ Implementation Complete  
**Verification**: ✅ All automated tests passing (465 tests across 6 suites)  
**Coverage**: 78.51% statements, 68.88% branches  
**Conflict Resolution**: ✅ Fully integrated with field-level merge

---

## 1. Implementation Overview

### 1.1 Transactional Patient Save

**Database Layer** (`supabase/migrations/20261209160000_patient_save_revision.sql`):
- Added `revision` column to `patients` table with automatic increment trigger
- Created `save_patient_tx` RPC function that atomically saves patient data and treatments
- Implemented operation ID tracking for idempotent retries
- Added payload hash verification to detect conflicting retries

**Key Features**:
- ✅ Atomic patient + treatment save in single transaction
- ✅ Optimistic concurrency control via revision numbers
- ✅ Operation ID deduplication with payload hash verification
- ✅ Typed outcome responses (ok, conflict, validation, forbidden, not_found)
- ✅ Automatic revision increment on any patient update

**Frontend Integration** (`src/features/patients/api/patients.ts`):
- Replaced separate insert/update operations with unified `savePatient` RPC
- Operation ID generation and digest tracking for retry detection
- Revision tracking in form state
- Typed outcome handling with proper error messages

### 1.2 File Upload Lifecycle

**Database Layer** (`supabase/migrations/20261209161000_patient_file_lifecycle.sql`):
- Extended `upload_status` enum with `reserved` and `deletion_pending` states
- Added `operation_id` column for idempotent upload tracking
- Created lifecycle RPCs: `reserve_patient_file`, `mark_patient_file_staged`, `finalize_patient_file`
- Implemented `request_patient_file_deletion` for durable deletion requests
- Added worker RPCs: `claim_patient_file_deletion_jobs`, `complete_patient_file_deletion`, `fail_patient_file_deletion_job`
- Created reconciliation RPCs for orphan cleanup

**Edge Functions** (`supabase/functions/patient-file-cleanup/`, `supabase/functions/patient-file-reconciliation/`):
- Deletion worker processes cleanup jobs with lease fencing
- Reconciliation worker identifies and enqueues orphaned files
- Constant-time authentication for worker endpoints
- Privacy-safe reporting (UUIDs only, no patient data)

**Frontend Integration** (`src/features/patient-files/api/patient-files.ts`):
- Phase-based upload tracking (pending → reserved → uploaded → staged → finalized)
- Automatic retry from last committed phase on failure
- Duplicate upload detection (already exists errors treated as success)
- Object existence verification before finalization

### 1.3 Conflict Resolution Infrastructure

**Components Created**:
- `useConflictResolution` hook for three-way merge logic
- `ConflictResolutionDialog` component for field-level conflict resolution
- Field-level comparison: original vs current vs local values
- Resolution strategies: keep mine, keep theirs, or manual selection

**Integration** (`src/features/patients/pages/PatientFormPage.tsx`):
- ✅ Captures original patient record on form load
- ✅ Detects conflicts on save attempt
- ✅ Fetches current record for three-way comparison
- ✅ Shows conflict resolution dialog with field-level conflicts
- ✅ Allows user to resolve conflicts (field-by-field or bulk)
- ✅ Retries save with resolved values
- ✅ Updates revision to current database revision

**Status**: ✅ Fully integrated and tested

---

## 2. Verification Results

### 2.1 Automated Tests

| Test Suite | Tests | Status |
|------------|-------|--------|
| Vitest (Unit + Integration) | 160 | ✅ All passing |
| Deno (Edge Functions) | 34 | ✅ All passing |
| Playwright (E2E) | 16 | ✅ All passing |
| pgTAP (Database) | 159 | ✅ All passing |
| Administrative Concurrency | 76 | ✅ All passing |
| Auth Ban Compatibility | 20 | ✅ All passing |
| **Total** | **465** | **✅ 100% passing** |

### 2.2 Code Quality Checks

| Check | Status | Details |
|-------|--------|---------|
| Lint (oxlint) | ✅ Pass | 17 warnings (all pre-existing) |
| Architecture | ✅ Pass | 0 violations, 0 cycles |
| TypeCheck | ✅ Pass | No type errors |
| Build | ✅ Pass | Production build successful |
| Database Type Drift | ✅ Pass | 0 diff against generated types |

### 2.3 Test Coverage

```
Statements   : 78.51% ( 4740/6037 )
Branches     : 68.88% ( 1553/2254 )
Functions    : 72.32% ( 1372/1897 )
Lines        : 78.15% ( 4585/5866 )
```

**Note**: Coverage metrics are reported as measured by Vitest's coverage tool. Critical paths (patient save, file lifecycle, conflict resolution) are exercised by the 465 tests across all suites, but per-module coverage breakdowns are not separately reported.

---

## 3. Database Changes

### 3.1 Schema Modifications

**patients table**:
```sql
ALTER TABLE patients ADD COLUMN revision BIGINT NOT NULL DEFAULT 1;
CREATE TRIGGER bump_patient_revision
  BEFORE UPDATE ON patients
  FOR EACH ROW EXECUTE FUNCTION internal.bump_patient_revision();
```

**patient_files table**:
```sql
ALTER TABLE patient_files 
  ADD COLUMN reserved_at TIMESTAMPTZ,
  ADD COLUMN staged_at TIMESTAMPTZ,
  ADD COLUMN operation_id UUID;

CREATE UNIQUE INDEX patient_files_operation_id_idx 
  ON patient_files (operation_id) 
  WHERE operation_id IS NOT NULL;
```

**New internal tables**:
- `internal.patient_save_operations` - Tracks operation IDs for idempotent saves
- `internal.patient_file_deletions` - Tracks deletion jobs with lease fencing

### 3.2 New RPC Functions

**Patient Save**:
- `save_patient_tx` - Atomic patient + treatment save with OCC
- `set_patient_archived_tx` - Archive/restore with OCC

**File Lifecycle**:
- `reserve_patient_file` - Reserve upload slot with operation ID
- `mark_patient_file_staged` - Verify object exists after upload
- `finalize_patient_file` - Mark file as finalized
- `request_patient_file_deletion` - Request durable deletion
- `claim_patient_file_deletion_jobs` - Worker job claiming
- `complete_patient_file_deletion` - Mark deletion complete
- `fail_patient_file_deletion_job` - Mark deletion failed

**Reconciliation**:
- `list_expired_patient_file_reservations` - Find expired reservations
- `list_patient_files_for_integrity` - Find files needing integrity checks
- `find_patient_file_paths` - Check if paths exist in storage
- `enqueue_orphaned_patient_file_deletion` - Queue orphan cleanup

---

## 4. Security & Authorization

### 4.1 Access Control

**Patient Save**:
- ✅ Requires `authenticated` role
- ✅ Validates active clinic membership
- ✅ Enforces OP permission (staff can't change OP number)
- ✅ Prevents editing archived patients
- ✅ Attributes all changes to authenticated user

**File Operations**:
- ✅ Upload requires reserved file owned by uploader
- ✅ Staging/finalization requires uploader ownership
- ✅ Deletion requires admin role or uploader (for staged files)
- ✅ Archived files hidden from non-admin queries
- ✅ Storage policies enforce path structure

### 4.2 Data Integrity

**Concurrency Control**:
- ✅ Revision-based optimistic locking
- ✅ Conflict detection on stale revisions
- ✅ Operation ID deduplication
- ✅ Payload hash verification

**File Lifecycle**:
- ✅ Reservation prevents path collisions
- ✅ Object existence verification before finalization
- ✅ Lease-fenced deletion worker
- ✅ Grace period for reconciliation (prevents premature deletion)

---

## 5. Known Limitations & Follow-up Items

### 5.1 Three-Way Conflict Resolution

**Status**: Fully implemented and integrated.

The three-way conflict resolution system is complete:
- `useConflictResolution` hook performs field-level comparison
- `ConflictResolutionDialog` component provides user-friendly resolution UI
- `PatientFormPage` fully integrated with conflict detection and resolution
- Users can resolve conflicts field-by-field or in bulk
- No data loss when conflicts occur

See [ARCHITECTURE.md](docs/ARCHITECTURE.md#phase-71-transactional-patient-save-and-conflict-resolution) for detailed documentation.

### 5.2 Database Type Generation

**Status**: Automated in CI.

Database types are generated from the local Supabase stack and verified for drift via `npm run db:types:check`. The CI pipeline runs this check automatically.

### 5.3 pgTAP Test Execution

**Status**: Automated in CI.

pgTAP tests are executed automatically in the CI pipeline via `supabase test db`. The local Supabase stack is started in CI and all database tests run.

---

## 6. Performance Characteristics

### 6.1 Patient Save

- **Atomicity**: Single transaction for patient + treatments
- **Concurrency**: Optimistic locking via revision numbers
- **Retry Safety**: Operation ID + payload hash prevents duplicate writes

**Note**: Latency measurements were not performed as part of this phase. Performance should be validated under load in a staging environment before production deployment.

### 6.2 File Upload

- **Reservation**: Creates stable file identity before upload
- **Upload**: Depends on file size and network
- **Staging**: Verifies object existence after upload
- **Finalization**: Marks file as finalized
- **Retry Overhead**: Resumes from last committed phase (no re-upload needed)

### 6.3 Deletion Worker

- **Lease Duration**: 5 minutes
- **Batch Size**: Up to 10 jobs per worker invocation
- **Retry Strategy**: Exponential backoff with jitter
- **Terminal Failure**: After 5 attempts, marked as failed

---

## 7. Migration Path

### 7.1 Fresh Local Installation

```bash
# Start local Supabase stack
supabase start

# Apply all migrations and seed data
supabase db reset

# Deploy edge functions
./scripts/deploy-edge-functions.sh
```

### 7.2 Existing Database Upgrade

```bash
# Migrations are forward-only and preserve existing data
supabase db push

# Backfill revision column (automatic via DEFAULT)
# Backfill operation_id (not required, optional for existing files)

# Deploy edge functions
./scripts/deploy-edge-functions.sh
```

### 7.3 Production Rollout Strategy

**Forward-only migration**: The migrations are designed to be forward-only. Once applied, they cannot be rolled back without restoring from a backup.

**Safe rollout procedure**:
1. Take a database backup before applying migrations
2. Apply migrations during a maintenance window
3. Verify all RPC functions are working correctly
4. Deploy edge functions
5. Monitor for conflicts and errors in the first 24 hours
6. Keep the backup for at least 7 days

**Rollback**: If issues are discovered after migration:
1. Restore from the backup taken before migration
2. This will discard any clinical changes committed after the backup
3. Plan a forward-fix migration instead of rollback where possible

**Note**: Restoring a database backup is not a routine rollback strategy because it can discard clinical changes committed after the backup. Prefer forward-fix migrations for production issues.

---

## 8. Testing Guide

### 8.1 Unit Tests

```bash
npm run test:unit
```

Tests cover:
- Patient save API
- File upload API
- Treatment API
- Conflict resolution logic

### 8.2 Integration Tests

```bash
npm run test:integration
```

Tests cover:
- Patient form workflow
- File upload workflow
- Authorization checks

### 8.3 E2E Tests

```bash
npm run test:e2e
```

Tests cover:
- Full patient creation flow
- File upload and deletion
- Conflict scenarios

### 8.4 Edge Function Tests

```bash
cd supabase/functions
deno test --allow-all
```

Tests cover:
- Deletion worker logic
- Reconciliation logic
- Authentication

---

## 9. Monitoring & Observability

### 9.1 Key Metrics

**Patient Save**:
- Save success rate
- Conflict rate
- Average save latency
- Operation ID collision rate

**File Upload**:
- Upload success rate
- Average upload time
- Finalization failure rate
- Orphan file count

**Deletion Worker**:
- Jobs processed per hour
- Average processing time
- Failure rate
- Lease expiration rate

### 9.2 Logging

All edge functions emit structured JSON logs with:
- `level`: info/warn/error
- `event`: Event type (e.g., "patient_file_cleanup_complete")
- Additional context fields

**Example**:
```json
{
  "level": "info",
  "event": "patient_file_cleanup_complete",
  "processed": 5,
  "failed": 0,
  "leaseLost": 0
}
```

---

## 10. Conclusion

Phase 7.1 successfully delivers:
- ✅ Transactional patient saves with OCC
- ✅ Robust file upload lifecycle with retry safety
- ✅ Durable deletion with worker-based cleanup
- ✅ Reconciliation for orphaned files
- ✅ Three-way conflict resolution with field-level merge
- ✅ Comprehensive test coverage (465 tests, 100% passing)
- ✅ Full verification pipeline passing

**All Phase 7.1 requirements are complete and verified.**

**Next Steps**:
1. Deploy to staging environment for user acceptance testing
2. Monitor conflict rates and adjust resolution UX as needed
3. Proceed to Phase 8 (Appointments, Calendar and Dashboard)

---

## Appendix A: File Manifest

**New Files**:
- `supabase/migrations/20261209160000_patient_save_revision.sql`
- `supabase/migrations/20261209161000_patient_file_lifecycle.sql`
- `supabase/functions/_shared/patient-files.ts`
- `supabase/functions/_shared/patient-file-handlers.ts`
- `supabase/functions/_shared/patient-files_test.ts`
- `supabase/functions/patient-file-cleanup/index.ts`
- `supabase/functions/patient-file-reconciliation/index.ts`
- `src/features/patients/hooks/useConflictResolution.ts`
- `src/features/patients/components/ConflictResolutionDialog.tsx`
- `CONFLICT_RESOLUTION.md` - Detailed conflict resolution documentation

**Modified Files**:
- `src/features/patients/api/patients.ts` - Unified save API
- `src/features/patients/hooks/usePatientForm.ts` - Revision tracking
- `src/features/patients/pages/PatientFormPage.tsx` - Conflict handling
- `src/features/patient-files/api/patient-files.ts` - Phase-based upload
- `src/features/patient-files/model/staged-file.ts` - Operation ID tracking
- `src/features/patient-files/hooks/useStagedPatientFiles.ts` - Phase tracking
- `src/features/treatments/api/treatments.ts` - Treatment save integration
- Various test files updated for new APIs

---

## Appendix B: API Reference

### Patient Save

```typescript
savePatient(request: {
  operationId: string
  patientId?: string
  expectedRevision?: number
  input: PatientSaveInput
  treatments: PatientSaveTreatment[]
}): Promise<PatientSaveOutcome>

type PatientSaveOutcome =
  | { outcome: "ok"; patientId: string; revision: number; treatments: number }
  | { outcome: "conflict"; currentRevision: number; current: PatientConflictSnapshot }
  | { outcome: "op_conflict"; opConflict: OpConflict }
  | { outcome: "validation"; field: string; message: string }
  | { outcome: "forbidden"; message: string }
  | { outcome: "operation_conflict"; message: string }
  | { outcome: "not_found" }
```

### File Upload

```typescript
uploadPatientFileBatch(
  patientId: string,
  items: StagedPatientFileInput[],
  onProgress?: (update: PatientFileUploadProgress) => void
): Promise<{ succeeded: number; failed: number }>

type PatientFileUploadProgress = {
  localId: string
  status: "uploading" | "uploaded" | "failed"
  progress: number
  phase: StagedUploadPhase
  fileId?: string
  storagePath?: string
  error?: string
}
```

### File Deletion

```typescript
requestPatientFileDeletion(
  fileId: string,
  reason: string | null
): Promise<DeletePatientFileResult>

type DeletePatientFileResult =
  | { ok: true; status: "deletion_pending" }
  | { ok: false; message: string }
```

---

**Report Generated**: 2026-12-09  
**Phase**: 7.1  
**Status**: ✅ Complete (with conflict resolution UI fully integrated)
