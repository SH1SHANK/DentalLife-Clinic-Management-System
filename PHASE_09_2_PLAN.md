# Phase 9.2 Plan: Google Calendar Architecture

**Branch**: `codex/phase-09-2-google-calendar-architecture`
**Date**: 2026-12-10
**Status**: Draft

---

## 1. Scope

Five improvements to the Google Calendar sync architecture, addressing audit findings G-03, G-06, G-07 and the approved Phase 9.2 roadmap:

| Area | Audit Finding | Goal |
|---|---|---|
| Transactional disconnect | G-06: orphaned sync jobs on disconnect | Atomically delete connection + pending jobs |
| Connection-generation fencing | New | Prevent stale worker updates after reconnect |
| Idempotency guarantees | Implicit | Verify and document existing guarantees |
| Worker fencing (early exit) | G-07: no circuit breaker | Stop processing when token refresh fails |
| Durable connection-level backoff | G-07: hammering API when down | Persist backoff across invocations |

### Out of scope

- Rate limiting on `google-calendar-retry` (G-03) — deferred; current risk is LOW and the RPC is service_role-only behind an admin/member auth gate
- Backfill on connect (G-05) — separate feature, deferred
- Patient file workers (Phase 9.3)
- Observability (Phase 9.4)

---

## 2. Current Architecture (as of Phase 9.1 merge at `145e676`)

### 2.1 Connection lifecycle

```
google-calendar-connect  →  upsert_google_calendar_connection  →  connection row (id=1)
google-calendar-disconnect  →  delete_google_calendar_connection  →  DELETE WHERE id=1
```

**Problem**: `delete_google_calendar_connection` deletes only the connection row. Pending sync jobs in `internal.google_calendar_sync_jobs` remain. Workers will claim them, fail with "Google Calendar is not connected", retry 8 times, then mark as failed. This wastes worker invocations and generates error logs.

### 2.2 Worker fencing

```
claim_google_calendar_sync_jobs  →  worker_token (UUID per claim)
complete/fail/reschedule/drop  →  WHERE worker_token = p_worker_token
```

Worker tokens prevent concurrent workers from processing the same job. Lease expires after 3 minutes. This is solid for concurrent-worker fencing.

**Problem**: No *generation* fencing. If a worker claims jobs under connection generation 1, then the admin disconnects and reconnects (creating generation 2), the old worker can still complete jobs and update appointment sync metadata against the new connection. The worker's Google API call will fail (token revoked), but the failure path writes `google_sync_status = 'failed'` to the appointment — corrupting state for the new connection.

### 2.3 Token refresh and retry

```
processSyncJobs:
  for each job:
    accessToken = getAccessToken()  // refreshes via Google OAuth
    upsertGoogleEvent() or deleteGoogleEvent()
    markSynced() or markCancelled()
```

**Problem**: If `getAccessToken()` fails (Google down, token revoked), the error is caught per-job. Each job independently fails, reschedules, or is marked permanent. All 10 claimed jobs will attempt `getAccessToken()` and fail independently. No early exit.

**Problem**: Backoff is per-job only (stored in `google_calendar_sync_jobs.available_at`). No connection-level backoff. If Google is down for 10 minutes, the worker is invoked every minute by cron, claims 10 jobs, fails all 10, reschedules. 60 failed attempts in 10 minutes.

---

## 3. Design

### 3.1 Transactional disconnect

**New RPC**: `disconnect_google_calendar(p_actor_id uuid)`

```sql
-- Atomically:
-- 1. Delete all pending sync jobs
-- 2. Delete the connection row
-- 3. Log audit event
```

This replaces `delete_google_calendar_connection` as the Edge Function's disconnect call. The old RPC remains for backward compatibility but is no longer called by the Edge Function.

**Edge Function change**: `handlers.disconnect` calls `disconnect_google_calendar` instead of `delete_google_calendar_connection`. Token revocation with Google remains fire-and-forget, but now happens *after* the atomic disconnect (so the connection is always cleaned up even if revocation fails).

### 3.2 Connection-generation fencing

**Schema change**: Add `generation bigint not null default 1` to `internal.google_calendar_connections`.

**Schema change**: Add `connection_generation bigint` to `internal.google_calendar_sync_jobs`.

**RPC changes**:
- `upsert_google_calendar_connection`: On INSERT, set `generation = 1`. On UPDATE (reconnect), set `generation = generation + 1`.
- `claim_google_calendar_sync_jobs`: Set `connection_generation = (SELECT generation FROM internal.google_calendar_connections WHERE id = 1)` on claimed jobs. Return `connection_generation` in result.
- `complete_google_calendar_sync_job`: Accept `p_connection_generation bigint`. Verify it matches current connection generation. If mismatch, delete job without updating appointment (return false).
- `fail_google_calendar_sync_job`: Same generation check.
- `reschedule_google_calendar_sync_job`: Same generation check.
- `drop_stale_google_calendar_sync_job`: Same generation check.

**Edge Function change**: `calendar-sync.ts` `SyncJob` interface gets `connection_generation` field. All store methods pass it to RPCs. `processSyncJobs` checks generation before processing each job — if mismatch, drops job silently.

**Deployment safety**: New RPC parameters have `default null`. If NULL, generation check is skipped. This allows the migration to deploy before the Edge Function update. After Edge Function deployment, a follow-up migration can make the parameter required.

### 3.3 Idempotency guarantees

**Already verified**:
- `complete_google_calendar_sync_job`: Deletes job row with `WHERE id = p_job_id AND worker_token = p_worker_token`. Second call returns false (row already deleted). ✅
- `upsertGoogleEvent`: PATCH if `google_event_id` exists, POST if not, handles 409 conflict with PATCH. Idempotent. ✅
- `deleteGoogleEvent`: DELETE returns 404 for missing events, treated as success. Idempotent. ✅

**New verification**: Add Deno test that simulates crash-after-API-call: worker processes job, Google API succeeds, but `markSynced` is not called. Job is re-claimed by next invocation. Second processing succeeds without duplicating the Google event.

### 3.4 Worker fencing — early exit on token failure

**Edge Function change**: In `processSyncJobs`, if `gateway.getAccessToken()` throws, break out of the loop. Don't process remaining jobs. They remain in the queue for the next invocation.

This is a simple change: wrap `getAccessToken()` in a try/catch at the loop level, not just the per-job level. If it fails, log the error and return the count of jobs processed so far.

**Benefit**: If Google is down or token is revoked, we don't waste time on each job individually. The worker returns quickly, and the next invocation (1 minute later) tries again.

### 3.5 Durable connection-level backoff

**Schema change**: Add `backoff_until timestamptz` to `internal.google_calendar_connections`.

**New RPC**: `set_google_calendar_backoff(p_until timestamptz)` — sets `backoff_until` on the connection.

**RPC change**: `complete_google_calendar_sync_job` clears `backoff_until` on success (sets to NULL).

**Edge Function change**: 
- `worker` handler checks `backoff_until` before processing. If `backoff_until > now()`, return `{ processed: 0, reason: "backoff" }`.
- If `getAccessToken()` fails, call `set_google_calendar_backoff` with exponential backoff (5 min, 10 min, 20 min, max 1 hour).

**Benefit**: If Google is down, the worker stops trying for a while. The cron job still fires every minute, but the worker returns immediately without claiming jobs or hitting Google. Backoff is cleared on the first successful sync.

---

## 4. Migration Strategy

Single migration file: `20261210120000_phase_9_2_google_calendar_architecture.sql`

### 4.1 Schema changes

```sql
-- Connection generation for fencing
ALTER TABLE internal.google_calendar_connections
  ADD COLUMN IF NOT EXISTS generation bigint NOT NULL DEFAULT 1;

-- Connection-level backoff
ALTER TABLE internal.google_calendar_connections
  ADD COLUMN IF NOT EXISTS backoff_until timestamptz;

-- Connection generation on sync jobs
ALTER TABLE internal.google_calendar_sync_jobs
  ADD COLUMN IF NOT EXISTS connection_generation bigint;
```

### 4.2 New RPCs

```sql
-- Atomic disconnect (replaces delete_google_calendar_connection for Edge Function use)
CREATE OR REPLACE FUNCTION public.disconnect_google_calendar(p_actor_id uuid DEFAULT NULL)
RETURNS void ...

-- Set connection backoff
CREATE OR REPLACE FUNCTION public.set_google_calendar_backoff(p_until timestamptz)
RETURNS void ...
```

### 4.3 Modified RPCs

```sql
-- Upsert increments generation on reconnect
CREATE OR REPLACE FUNCTION public.upsert_google_calendar_connection(...)
-- ON CONFLICT: generation = google_calendar_connections.generation + 1

-- Claim includes connection_generation in result
CREATE OR REPLACE FUNCTION public.claim_google_calendar_sync_jobs(...)
-- Returns connection_generation column
-- Sets connection_generation from current connection

-- Completion RPCs accept and verify connection_generation
CREATE OR REPLACE FUNCTION public.complete_google_calendar_sync_job(
  ...,
  p_connection_generation bigint DEFAULT NULL
) ...

CREATE OR REPLACE FUNCTION public.fail_google_calendar_sync_job(
  ...,
  p_connection_generation bigint DEFAULT NULL
) ...

CREATE OR REPLACE FUNCTION public.reschedule_google_calendar_sync_job(
  ...,
  p_connection_generation bigint DEFAULT NULL
) ...

CREATE OR REPLACE FUNCTION public.drop_stale_google_calendar_sync_job(
  ...,
  p_connection_generation bigint DEFAULT NULL
) ...

-- Successful completion clears backoff
-- (inside complete_google_calendar_sync_job)
```

### 4.4 Deployment order

1. Deploy migration (adds columns with defaults, new RPCs, modifies existing RPCs with optional parameters)
2. Deploy Edge Function update (passes connection_generation, checks backoff)
3. All changes are backward-compatible during the window between steps 1 and 2

---

## 5. Edge Function Changes

### 5.1 `handlers.ts` — disconnect

```typescript
export async function disconnect(request: Request): Promise<Response> {
  // ... auth check ...
  
  // Get connection for token revocation
  const { data: rows } = await admin.rpc("get_google_calendar_connection", {
    p_include_secret: true,
  });
  const connection = Array.isArray(rows) ? rows[0] : rows;
  
  // Atomic disconnect (deletes connection + pending jobs)
  const { error } = await admin.rpc("disconnect_google_calendar", {
    p_actor_id: user.id,
  });
  if (error) throw error;
  
  // Best-effort token revocation
  if (connection?.encrypted_refresh_token && connection?.token_iv) {
    const token = await decryptRefreshToken(
      connection.encrypted_refresh_token,
      connection.token_iv,
    );
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
    }).catch(() => undefined);
  }
  
  return json(request, { disconnected: true });
}
```

### 5.2 `handlers.ts` — worker

```typescript
export async function worker(request: Request): Promise<Response> {
  // ... auth check ...
  
  const { data: connectionRows } = await admin.rpc("get_google_calendar_connection", {
    p_include_secret: false,
  });
  const connection = Array.isArray(connectionRows) ? connectionRows[0] : connectionRows;
  
  if (connection?.status !== "connected") {
    return json(request, { processed: 0, reason: "not_connected" });
  }
  
  // Check backoff
  if (connection?.backoff_until && new Date(connection.backoff_until) > new Date()) {
    return json(request, { processed: 0, reason: "backoff" });
  }
  
  const processed = await processSyncJobs(
    createSupabaseSyncStore(admin),
    createGoogleCalendarGateway(admin),
  );
  
  return json(request, { processed });
}
```

Wait — `get_google_calendar_connection` doesn't currently return `backoff_until`. We need to add it to the return type.

### 5.3 `calendar-sync.ts` — processSyncJobs

```typescript
export async function processSyncJobs(
  store: SyncJobStore,
  gateway: GoogleCalendarGateway,
  nowMs: () => number = () => Date.now(),
): Promise<number> {
  const jobs = await store.claimJobs(10);
  let processed = 0;
  let tokenFailure = false;

  for (const job of jobs) {
    // ... stale revision check (existing) ...
    
    try {
      const accessToken = await gateway.getAccessToken();
      // ... process job ...
      processed++;
    } catch (error) {
      if (isTokenFailure(error)) {
        // Don't process remaining jobs — token is bad
        tokenFailure = true;
        await handleJobFailure(store, job, error, true, nowMs);
        break;
      }
      await handleJobFailure(store, job, error, true, nowMs);
    }
  }

  return processed;
}
```

### 5.4 `calendar-sync.ts` — SyncJobStore interface

```typescript
export interface SyncJobStore {
  claimJobs: (limit: number) => Promise<SyncJob[]>;
  getAppointment: (appointmentId: string) => Promise<AppointmentForGoogle | null>;
  deleteJob: (jobId: string, workerToken?: string, connectionGeneration?: number) => Promise<void>;
  markCancelled: (
    appointmentId: string,
    revision: number,
    syncedAt: string,
    jobId?: string,
    workerToken?: string,
    connectionGeneration?: number,
  ) => Promise<void>;
  markSynced: (params: {
    jobId?: string;
    workerToken?: string;
    appointmentId: string;
    revision: number;
    eventId: string;
    calendarId: string;
    syncedAt: string;
    syncError: string | null;
    connectionGeneration?: number;
  }) => Promise<void>;
  rescheduleJob: (
    jobId: string,
    availableAt: string,
    lastError: string,
    workerToken?: string,
    connectionGeneration?: number,
  ) => Promise<void>;
  markFailed: (
    appointmentId: string,
    revision: number,
    message: string,
    jobId: string,
    workerToken?: string,
    connectionGeneration?: number,
  ) => Promise<void>;
  setBackoff: (until: string) => Promise<void>;
}
```

---

## 6. Test Plan

### 6.1 pgTAP tests (new)

| Test | Description |
|---|---|
| `disconnect_google_calendar` deletes connection and pending jobs | Atomic cleanup verified |
| `disconnect_google_calendar` logs audit event | Audit trail verified |
| `upsert_google_calendar_connection` increments generation on reconnect | Generation fencing verified |
| `claim_google_calendar_sync_jobs` returns connection_generation | Claim includes generation |
| `complete_google_calendar_sync_job` rejects mismatched generation | Stale worker prevented |
| `complete_google_calendar_sync_job` clears backoff_until | Backoff cleared on success |
| `fail_google_calendar_sync_job` rejects mismatched generation | Stale worker prevented |
| `set_google_calendar_backoff` sets backoff_until | Backoff set correctly |

### 6.2 Deno tests (new)

| Test | Description |
|---|---|
| `disconnect` calls atomic RPC and revokes token | End-to-end disconnect flow |
| `worker` returns early when in backoff | Backoff check verified |
| `processSyncJobs` stops on token failure | Early exit verified |
| `processSyncJobs` passes connection_generation to store | Generation fencing in Edge Function |
| Idempotency: re-processing after crash doesn't duplicate event | Crash recovery verified |

### 6.3 Existing tests (preserved)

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

# Shell suites
./scripts/test-scheduling-concurrency.sh
./scripts/test-administrative-concurrency.sh
./scripts/test-auth-ban-compatibility.sh
```

---

## 8. Delivery

1. **Migration**: `20261210120000_phase_9_2_google_calendar_architecture.sql`
2. **Edge Function updates**: `handlers.ts`, `calendar-sync.ts`, `google-calendar.ts`
3. **Tests**: pgTAP + Deno
4. **Documentation**: Update `PHASE_09_2_REPORT.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_FUNCTIONS.md`
5. **PR**: To `main` with full CI verification

---

## 9. Risk Assessment

| Risk | Mitigation |
|---|---|
| Migration breaks existing RPCs | All parameter additions have defaults; backward-compatible |
| Edge Function deploy lag behind migration | Optional parameters with NULL default skip generation check |
| Backoff prevents sync after transient failure | Backoff cleared on first success; max 1 hour |
| Generation fencing breaks existing jobs | Existing jobs have NULL generation; NULL check skips verification |
| Disconnect deletes jobs that should be preserved | Intentional — jobs are invalid without a connection |

---

## 10. Open Questions

None. The design is complete and ready for implementation.
