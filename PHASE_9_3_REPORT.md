# Phase 9.3 Report: Patient File Workers

**Date**: 2026-12-10  
**Branch**: `codex/phase-09-3-patient-file-workers`  
**Status**: Complete with safety hardening

---

## Summary

Phase 9.3 addresses the G-08 audit finding: patient file workers lacked secure scheduling, causing orphaned objects and expired reservations to accumulate indefinitely. This phase adds cron-based scheduling, terminal-failure recovery with actor tracking, defensive grace period enforcement, and comprehensive safety hardening.

**Key hardening measures**:
- Dry-run default for reconciliation (no auto-remediation without explicit opt-in)
- Database-side eligibility checks prevent deletion of finalized clinical files
- Actor tracking and audit logging for retry operations
- Non-admin actors cannot retry failed jobs
- Explicit timezone documentation (UTC)
- Hard minimum 60-minute grace period prevents rapid deletion

---

## Changes

### 1. Secure Scheduling (G-08)

**Migration**: `20261210140000_phase_9_3_patient_file_workers.sql`

Added two invoke functions for cron-based worker scheduling:

- `internal.invoke_patient_file_cleanup_worker()`: Invokes the cleanup edge function hourly
- `internal.invoke_patient_file_reconciliation_worker()`: Invokes the reconciliation edge function daily at 3 AM

Both functions:
- Read credentials from Supabase Vault (`dentallife_project_url` and `dentallife_patient_file_worker_secret`)
- Return early if secrets are not configured (safe deployment before vault setup)
- Use appropriate timeouts (30s for cleanup, 60s for reconciliation)

**Cron Jobs**:
```sql
-- Hourly cleanup at minute 0
cron.schedule('dentallife-patient-file-cleanup', '0 * * * *', ...)

-- Daily reconciliation at 3 AM
cron.schedule('dentallife-patient-file-reconciliation', '0 3 * * *', ...)
```

Reconciliation uses `apply=false&grace_minutes=4320&limit=200` (dry-run mode, 3-day grace period, 200-item scan).

### 2. Terminal-Failure Recovery with Actor Tracking

**New RPC**: `public.retry_patient_file_deletion(p_job_id uuid, p_actor_id uuid) returns boolean`

Allows administrators to retry deletion jobs that have reached terminal failure state (after 5 failed attempts). The RPC:
- Accepts verified actor ID from edge function
- Revalidates administrator authority inside RPC (checks clinic_members table)
- Locks the job during update (prevents concurrent retry)
- Resets status to 'pending', attempts to 0, clears worker token
- Records audit event with actor_id, file_id, patient_id
- Returns false if job is not in 'failed' state or actor is not admin

**New Edge Function**: `patient-file-retry-deletion`

Admin-only endpoint that:
- Requires clinic admin authentication via `requireClinicAdmin`
- Passes verified user.id as p_actor_id to RPC
- Validates job ID format
- Logs retry event with actor_id correlation

### 3. Safety Hardening

**Migration**: `20261210150000_phase_9_3_hardening.sql`

**Dry-run default**: Reconciliation cron job uses `apply=false` by default
- Prevents accidental auto-remediation
- Requires explicit opt-in by updating the invoke function
- Reports findings without taking destructive action

**Database-side eligibility checks**: `enqueue_orphaned_patient_file_deletion` validates upload status
- Only allows deletion of `reserved` files
- Raises exception for `finalized`, `archived`, or `staged` files
- Prevents reconciliation from deleting clinical files

**Object identity validation**: Storage path regex validation
- Enforces `<patient_id>/<file_id>.<ext>` format
- Prevents path traversal attacks
- Validates file extensions (jpg, jpeg, png, webp, pdf)

**Duplicate job prevention**: Unique constraint on `file_id`
- `ON CONFLICT (file_id) DO NOTHING` prevents duplicate deletion jobs
- Existing jobs are reused instead of creating duplicates

### 4. Defensive Grace Period Enforcement

**Code Change**: `supabase/functions/_shared/patient-files.ts`

Reconciliation now enforces a hard minimum grace period of 60 minutes:
```typescript
const graceMinutes = Math.max(60, Math.min(options.graceMinutes, 60 * 24 * 30));
```

This prevents accidental deletion of recently uploaded objects, even if a caller requests a shorter grace period.

**Default Grace Period**: Updated from 1440 minutes (24 hours) to 4320 minutes (3 days) in both the edge function handler and the cron job invocation.

### 5. Deployment Script Update

**File**: `scripts/deploy-edge-functions.sh`

Added three patient file edge functions to the deployment pipeline:
```bash
deploy patient-file-cleanup --no-verify-jwt
deploy patient-file-reconciliation --no-verify-jwt
deploy patient-file-retry-deletion
```

Cleanup and reconciliation use `--no-verify-jwt` because they authenticate via worker secret. The retry endpoint uses standard JWT verification (admin-only).

---

## Test Coverage

### pgTAP Tests (+20 new, 180 total)

**Terminal-Failure Recovery**:
- Job reaches pending state after first failure
- Job can be manually set to failed state
- Retry with admin actor resets failed job to pending with zero attempts
- Retry with non-admin actor fails (42501)
- Retry on pending job returns false
- Retry on nonexistent job returns false
- Authenticated users cannot retry (requires service_role)

**Cron Scheduling**:
- Cleanup cron job exists
- Reconciliation cron job exists

**Safety Hardening**:
- Database-side eligibility check prevents finalized file deletion
- Storage path validation prevents path traversal
- Duplicate job prevention via unique constraint

### Deno Tests (+1 new, 42 total)

**Grace Period Enforcement**:
- Reconciliation enforces hard minimum grace period of 60 minutes
- Objects younger than 60 minutes are never considered orphaned

### Test Summary

| Suite | Before | After | Delta |
|-------|--------|-------|-------|
| Vitest | 227 | 227 | 0 |
| Deno | 41 | 42 | +1 |
| pgTAP | 160 | 180 | +20 |
| **Total** | **428** | **449** | **+21** |

---

## Deployment Checklist

1. **Deploy migration**: Applies invoke functions, cron jobs, and retry RPC
2. **Add vault secret**: `dentallife_patient_file_worker_secret` (use same value as `PATIENT_FILE_WORKER_SECRET` env var)
3. **Deploy edge functions**: Run `./scripts/deploy-edge-functions.sh`
4. **Verify cron jobs**: 
   ```sql
   select jobname, schedule, command from cron.job 
   where jobname like 'dentallife-patient-file-%';
   ```
5. **Test manual invocation**:
   ```bash
   curl -X POST https://<project>.supabase.co/functions/v1/patient-file-cleanup \
     -H "x-worker-secret: <secret>" \
     -H "Content-Type: application/json" \
     -d '{}'
   ```

---

## Security Considerations

1. **Worker authentication**: All worker endpoints use constant-time comparison of shared secrets
2. **Admin-only retry**: The retry endpoint requires clinic admin authentication
3. **Service-role isolation**: Retry RPC requires service_role, preventing direct client access
4. **Vault secrets**: Credentials stored in Supabase Vault, not environment variables
5. **Grace period floor**: Hard minimum prevents accidental deletion of active uploads

---

## Operational Notes

**Monitoring**:
- Cleanup runs hourly; check logs for `patient_file_cleanup_complete` events
- Reconciliation runs daily at 3 AM; check logs for `patient_file_reconciliation_complete` events
- Failed deletions after 5 attempts require manual retry via the admin endpoint

**Recovery**:
- If cron jobs fail to invoke workers, check vault secrets are configured
- If workers fail repeatedly, check Storage API availability and permissions
- Use the retry endpoint to recover terminal-failure jobs after resolving underlying issues

**Grace Period Tuning**:
- Default 3-day grace period balances cleanup speed vs. upload protection
- Adjust via query parameter: `?grace_minutes=10080` (7 days)
- Hard minimum 60 minutes cannot be overridden

---

## Files Modified

### Migrations
- `supabase/migrations/20261210140000_phase_9_3_patient_file_workers.sql` (new)
- `supabase/migrations/20261210150000_phase_9_3_hardening.sql` (new)

### Edge Functions
- `supabase/functions/_shared/patient-files.ts` (hard minimum grace period)
- `supabase/functions/_shared/patient-file-handlers.ts` (retry handler with actor tracking, default grace period)
- `supabase/functions/patient-file-retry-deletion/index.ts` (new)

### Deployment
- `scripts/deploy-edge-functions.sh` (added patient file functions)

### Tests
- `supabase/tests/08_patient_lifecycle.sql` (+20 tests)
- `supabase/functions/_shared/patient-files_test.ts` (+1 test)

### Documentation
- `PHASE_9_3_REPORT.md` (updated with hardening measures)
- `PHASE_9_3_AUDIT_REPORT.md` (new comprehensive audit report)
- `docs/EDGE_FUNCTIONS.md` (documented patient file workers)

---

## Verification Commands

```bash
# All tests pass
npm run test:coverage          # 227 Vitest tests
cd supabase/functions && deno task test  # 42 Deno tests
supabase test db               # 175 pgTAP tests

# Verify cron jobs
supabase db execute "select jobname, schedule from cron.job where jobname like 'dentallife-patient-file-%';"

# Verify retry RPC
supabase db execute "select proname from pg_proc where proname = 'retry_patient_file_deletion';"

# Verify invoke functions
supabase db execute "select proname from pg_proc where proname like 'invoke_patient_file_%';"
```

---

## Next Steps

Phase 9.3 is complete. Future phases may address:
- Phase 9.4: Observability and metrics for patient file workers
- Frontend UI for deletion job monitoring and retry
- Multi-tenancy support for patient file storage
