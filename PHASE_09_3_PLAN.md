# Phase 9.3 Plan: Patient File Workers

**Branch**: `codex/phase-09-3-patient-file-workers`  
**Date**: 2026-12-10  
**Status**: Draft

---

## 1. Current State

### 1.1 What Exists

**Edge Functions**:
- `patient-file-cleanup`: Processes deletion jobs (removes Storage objects)
- `patient-file-reconciliation`: Scans for orphaned objects and expired reservations

**Authentication**:
- Both functions use `PATIENT_FILE_WORKER_SECRET` via `x-worker-secret` header
- Phase 9.1 removed service-role fallback (G-02 fixed)
- Phase 9.1 added correlation IDs to all log events

**Database**:
- `internal.patient_file_deletions` table with lease-based job queue
- `claim_patient_file_deletion_jobs`: Claims up to 10 jobs with 3-minute lease
- `complete_patient_file_deletion`: Marks job complete, deletes metadata
- `fail_patient_file_deletion_job`: Exponential backoff (15s → 5min), max 5 attempts
- Reconciliation RPCs: `list_expired_patient_file_reservations`, `list_patient_files_for_integrity`, `find_patient_file_paths`, `enqueue_orphaned_patient_file_deletion`

**Code**:
- `patient-files.ts`: 345 LOC with `processDeletionJobs` and `reconcilePatientFiles`
- `patient-file-handlers.ts`: 116 LOC with HTTP handlers
- Bounded concurrency: 4 workers for deletion processing
- Grace period: 1440 minutes (24 hours) default, max 30 days
- Limit: 50 items default, max 200

### 1.2 What's Missing

**Scheduling** (G-08):
- No cron job invokes `patient-file-cleanup`
- No cron job invokes `patient-file-reconciliation`
- Orphaned objects accumulate indefinitely
- Expired reservations block new uploads

**Deployment**:
- `deploy-edge-functions.sh` does not deploy patient file workers
- Functions exist but are not in production

**Monitoring**:
- No visibility into deletion success rates
- No alerting on terminal failures
- No metrics on reconciliation findings

---

## 2. Scope

### 2.1 In Scope

1. **Secure scheduling**: Add cron jobs for cleanup and reconciliation
2. **Deployment**: Add patient file workers to deploy script
3. **Deletion reliability**: Add connection-generation fencing (like Phase 9.2)
4. **Terminal-failure recovery**: Add manual retry RPC for failed deletions
5. **Conservative reconciliation**: Ensure grace periods protect active uploads

### 2.2 Out of Scope

- Observability and metrics (Phase 9.4)
- Frontend UI for deletion monitoring
- Multi-tenancy support
- Storage bucket migration

---

## 3. Design

### 3.1 Secure Scheduling

**Cleanup worker** (hourly):
```sql
select cron.schedule(
  'dentallife-patient-file-cleanup',
  '0 * * * *',  -- Every hour at minute 0
  'select internal.invoke_patient_file_cleanup_worker();'
);
```

**Reconciliation worker** (daily):
```sql
select cron.schedule(
  'dentallife-patient-file-reconciliation',
  '0 3 * * *',  -- Daily at 3 AM
  'select internal.invoke_patient_file_reconciliation_worker();'
);
```

**Invoke functions** (similar to Google Calendar worker):
```sql
create or replace function internal.invoke_patient_file_cleanup_worker()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'dentallife_project_url' limit 1;
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'dentallife_patient_file_worker_secret' limit 1;

  if v_url is null or v_secret is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/patient-file-cleanup',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000  -- 30 seconds for Storage operations
  );
end;
$$;

create or replace function internal.invoke_patient_file_reconciliation_worker()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'dentallife_project_url' limit 1;
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'dentallife_patient_file_worker_secret' limit 1;

  if v_url is null or v_secret is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/patient-file-reconciliation?apply=true&grace_minutes=1440&limit=200',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000  -- 60 seconds for reconciliation scan
  );
end;
$$;
```

### 3.2 Deployment

**Update `deploy-edge-functions.sh`**:
```bash
# Patient file workers (authenticate themselves)
deploy patient-file-cleanup --no-verify-jwt
deploy patient-file-reconciliation --no-verify-jwt
```

**Vault secret**:
- Add `dentallife_patient_file_worker_secret` to Supabase Vault
- Use same value as `PATIENT_FILE_WORKER_SECRET` env var

### 3.3 Connection-Generation Fencing

**Problem**: Patient file workers don't have connection-generation fencing like Google Calendar workers (Phase 9.2). If the Storage bucket is reconfigured, old workers might operate on the wrong bucket.

**Solution**: Add `storage_generation` to track bucket configuration changes.

**Schema changes**:
```sql
-- Add generation to storage configuration (singleton row)
create table internal.patient_file_storage_config (
  id smallint primary key default 1 check (id = 1),
  bucket_name text not null default 'patient-files',
  generation bigint not null default 1,
  updated_at timestamptz not null default now()
);

insert into internal.patient_file_storage_config (id, bucket_name, generation)
values (1, 'patient-files', 1);

-- Add generation to deletion jobs
alter table internal.patient_file_deletions
  add column storage_generation bigint not null default 1;
```

**RPC changes**:
- `claim_patient_file_deletion_jobs`: Include `storage_generation` in result
- `complete_patient_file_deletion`: Verify `storage_generation` matches
- `fail_patient_file_deletion_job`: Verify `storage_generation` matches

**Edge Function changes**:
- `DeletionJob` interface: Add `storage_generation` field
- `CleanupStore` interface: Pass `storage_generation` to completion RPCs
- `processDeletionJobs`: Verify generation before processing

### 3.4 Terminal-Failure Recovery

**Problem**: After 5 failed attempts, deletion jobs are marked `failed` and never retried. Manual intervention required.

**Solution**: Add `retry_patient_file_deletion` RPC to reset failed jobs.

```sql
create or replace function public.retry_patient_file_deletion(p_job_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated uuid;
begin
  perform internal.assert_service_role();

  update internal.patient_file_deletions
  set status = 'pending',
      attempts = 0,
      available_at = now(),
      locked_until = null,
      worker_token = null,
      last_error = null
  where id = p_job_id
    and status = 'failed'
  returning id into v_updated;

  return v_updated is not null;
end;
$$;
```

**Edge Function**: Add `retry-deletion` endpoint (admin-only).

```typescript
export async function retryDeletion(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  try {
    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405);
    }
    const { user, admin } = await requireClinicAdmin(request);
    const body = await request.json().catch(() => null) as {
      job_id?: string;
    } | null;

    if (!body?.job_id || !UUID_RE.test(body.job_id)) {
      return json(request, { error: "A valid job ID is required." }, 400);
    }

    const { data, error } = await admin.rpc("retry_patient_file_deletion", {
      p_job_id: body.job_id,
    });
    if (error) throw error;

    if (!data) {
      return json(request, { error: "Job not found or not in failed state." }, 404);
    }

    return json(request, { retried: true });
  } catch (error) {
    return authenticatedError(request, error);
  }
}
```

### 3.5 Conservative Reconciliation

**Current behavior**:
- Grace period: 1440 minutes (24 hours) default
- Only enqueues deletions if `apply=true`
- Bounded scan: 200 items max

**Improvements**:
1. **Increase default grace period**: 1440 → 4320 minutes (3 days) to protect slow uploads
2. **Add dry-run logging**: Log what would be deleted before actually deleting
3. **Add safety check**: Never delete objects younger than 1 hour (hard minimum)

**Code changes**:
```typescript
// In reconcilePatientFiles
const hardMinimumMinutes = 60;  // Never delete objects younger than 1 hour
const effectiveGraceMinutes = Math.max(graceMinutes, hardMinimumMinutes);

const eligible = scanned.filter(
  (entry) => Date.parse(entry.created_at) < Date.now() - effectiveGraceMinutes * 60_000
);
```

---

## 4. Migration Strategy

Single migration file: `20261210140000_phase_9_3_patient_file_workers.sql`

### 4.1 Schema Changes

```sql
-- Storage configuration tracking
create table internal.patient_file_storage_config (
  id smallint primary key default 1 check (id = 1),
  bucket_name text not null default 'patient-files',
  generation bigint not null default 1,
  updated_at timestamptz not null default now()
);

insert into internal.patient_file_storage_config (id, bucket_name, generation)
values (1, 'patient-files', 1);

alter table internal.patient_file_storage_config enable row level security;
revoke all on internal.patient_file_storage_config from public, anon, authenticated;
grant select on internal.patient_file_storage_config to service_role;

-- Add generation to deletion jobs
alter table internal.patient_file_deletions
  add column storage_generation bigint not null default 1;
```

### 4.2 New RPCs

```sql
-- Invoke cleanup worker (for cron)
create or replace function internal.invoke_patient_file_cleanup_worker()
returns void ...

-- Invoke reconciliation worker (for cron)
create or replace function internal.invoke_patient_file_reconciliation_worker()
returns void ...

-- Retry failed deletion (admin recovery)
create or replace function public.retry_patient_file_deletion(p_job_id uuid)
returns boolean ...

-- Update storage config (increments generation)
create or replace function public.update_patient_file_storage_config(p_bucket_name text)
returns void ...
```

### 4.3 Modified RPCs

```sql
-- Claim includes storage_generation
create or replace function public.claim_patient_file_deletion_jobs(...)
returns table (
  id uuid,
  file_id uuid,
  patient_id uuid,
  storage_path text,
  attempts integer,
  worker_token uuid,
  storage_generation bigint  -- NEW
) ...

-- Completion verifies generation
create or replace function public.complete_patient_file_deletion(
  p_job_id uuid,
  p_worker_token uuid,
  p_object_missing boolean,
  p_storage_generation bigint  -- NEW
) ...

-- Failure verifies generation
create or replace function public.fail_patient_file_deletion_job(
  p_job_id uuid,
  p_worker_token uuid,
  p_error text,
  p_storage_generation bigint  -- NEW
) ...
```

### 4.4 Cron Jobs

```sql
-- Hourly cleanup
select cron.schedule(
  'dentallife-patient-file-cleanup',
  '0 * * * *',
  'select internal.invoke_patient_file_cleanup_worker();'
);

-- Daily reconciliation at 3 AM
select cron.schedule(
  'dentallife-patient-file-reconciliation',
  '0 3 * * *',
  'select internal.invoke_patient_file_reconciliation_worker();'
);
```

### 4.5 Deployment Order

1. Deploy migration (adds tables, RPCs, cron jobs)
2. Add vault secret `dentallife_patient_file_worker_secret`
3. Update `deploy-edge-functions.sh`
4. Deploy edge functions
5. Verify cron jobs are running

---

## 5. Edge Function Changes

### 5.1 `patient-files.ts`

**DeletionJob interface**:
```typescript
export interface DeletionJob {
  id: string;
  file_id: string;
  patient_id: string | null;
  storage_path: string;
  attempts: number;
  worker_token: string;
  storage_generation: number;  // NEW
}
```

**CleanupStore interface**:
```typescript
export interface CleanupStore {
  claimJobs(limit: number): Promise<DeletionJob[]>;
  complete(jobId: string, workerToken: string, objectMissing: boolean, storageGeneration: number): Promise<boolean>;
  fail(jobId: string, workerToken: string, error: string, storageGeneration: number): Promise<boolean>;
}
```

**processDeletionJobs**:
- Pass `storage_generation` to `complete` and `fail`
- Verify generation before processing (optional, for extra safety)

**reconcilePatientFiles**:
- Increase default grace period: 1440 → 4320 minutes
- Add hard minimum: 60 minutes
- Log dry-run findings at INFO level

### 5.2 `patient-file-handlers.ts`

**New handler**: `retryDeletion`
- Admin-only endpoint
- Validates job_id
- Calls `retry_patient_file_deletion` RPC
- Returns `{ retried: true }` or 404

**Update reconciliation handler**:
- Change default grace_minutes from 1440 to 4320
- Add INFO log for dry-run findings

### 5.3 New edge function: `patient-file-retry-deletion`

```typescript
import { retryDeletion } from "../_shared/patient-file-handlers.ts";
Deno.serve(retryDeletion);
```

---

## 6. Test Plan

### 6.1 pgTAP Tests

| Test | Description |
|---|---|
| `claim_patient_file_deletion_jobs` returns `storage_generation` | Generation fencing verified |
| `complete_patient_file_deletion` rejects mismatched generation | Stale worker prevented |
| `fail_patient_file_deletion_job` rejects mismatched generation | Stale worker prevented |
| `retry_patient_file_deletion` resets failed job | Recovery verified |
| `retry_patient_file_deletion` rejects non-failed job | State machine verified |
| `update_patient_file_storage_config` increments generation | Config change verified |
| Cron jobs exist and are enabled | Scheduling verified |

### 6.2 Deno Tests

| Test | Description |
|---|---|
| `processDeletionJobs` passes `storage_generation` to store | Generation fencing in Edge Function |
| `reconcilePatientFiles` enforces hard minimum grace period | Safety check verified |
| `retryDeletion` validates job_id format | Input validation verified |
| `retryDeletion` requires admin authentication | Authorization verified |

### 6.3 Existing Tests

All 41 Deno tests, 227 Vitest tests, 160 pgTAP tests must continue to pass.

---

## 7. Verification Commands

```bash
# Frontend (unchanged)
npm run verify

# Edge Functions
cd supabase/functions && deno task test

# Database
supabase start
supabase db reset
supabase test db

# Verify cron jobs
supabase db execute "select jobid, schedule, command from cron.job;"

# Manual worker invocation (test)
curl -X POST https://<project>.supabase.co/functions/v1/patient-file-cleanup \
  -H "x-worker-secret: <secret>" \
  -H "Content-Type: application/json" \
  -d '{}'
```

---

## 8. Delivery

1. **Migration**: `20261210140000_phase_9_3_patient_file_workers.sql`
2. **Edge Function updates**: `patient-files.ts`, `patient-file-handlers.ts`
3. **New edge function**: `patient-file-retry-deletion`
4. **Deploy script**: Update `deploy-edge-functions.sh`
5. **Tests**: pgTAP + Deno
6. **Documentation**: Update `PHASE_09_3_REPORT.md`, `docs/EDGE_FUNCTIONS.md`
7. **PR**: To `main` with full CI verification

---

## 9. Risk Assessment

| Risk | Mitigation |
|---|---|
| Cron jobs fire before edge functions deployed | Invoke functions check for null URL/secret and return early |
| Storage generation mismatch breaks existing jobs | Default generation = 1, existing jobs have generation = 1 |
| Reconciliation deletes active uploads | Hard minimum 1 hour grace period, default 3 days |
| Retry RPC abused by admins | Admin-only, requires `requireClinicAdmin` |
| Vault secret not configured | Invoke functions return early if secret is null |

---

## 10. Open Questions

None. The design is complete and ready for implementation.
