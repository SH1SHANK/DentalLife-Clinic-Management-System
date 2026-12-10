# Phase 9 Audit: Edge Functions Architecture

**Branch**: `codex/phase-09-edge-functions-architecture`
**Date**: 2026-12-10
**Status**: Read-only audit complete. Implementation plan pending approval.

---

## 1. Current Architecture

### 1.1 Function Inventory

14 Deno Edge Functions, each a thin entry point delegating to 6 shared modules:

| Entry Point | Shared Handler | Auth Gate |
|---|---|---|
| `submit-access-request` | `auth-handlers.submitAccessRequest` | None (public, rate-limited) |
| `list-access-requests` | `auth-handlers.listAccessRequests` | `requireClinicAdmin` |
| `approve-access-request` | `auth-handlers.approveAccessRequest` | `requireClinicAdmin` |
| `reject-access-request` | `auth-handlers.rejectAccessRequest` | `requireClinicAdmin` |
| `manage-staff` | `auth-handlers.manageStaff` | `requireClinicAdmin` |
| `complete-account-setup` | `auth-handlers.completeAccountSetup` | `requireClinicMember` |
| `google-calendar-connect` | `handlers.connect` | `requireClinicAdmin` |
| `google-calendar-callback` | `handlers.callback` | OAuth state verification |
| `google-calendar-disconnect` | `handlers.disconnect` | `requireClinicAdmin` |
| `google-calendar-status` | `handlers.status` | `requireClinicAdmin` |
| `google-calendar-retry` | `handlers.retryAppointment` | `requireClinicMember` |
| `google-calendar-worker` | `handlers.worker` | `x-worker-secret` header |
| `patient-file-cleanup` | `patient-file-handlers.cleanup` | Worker secret or service key |
| `patient-file-reconciliation` | `patient-file-handlers.reconciliation` | Worker secret or service key |

### 1.2 Shared Module Map

```
_shared/
├── clinic-edge.ts          (215 LOC) — Core infrastructure: CORS, auth, service client, logging
├── auth-handlers.ts        (418 LOC) — Access requests, staff provisioning, account setup
├── handlers.ts             (309 LOC) — Google Calendar OAuth flow, status, worker invocation
├── google-calendar.ts      (307 LOC) — Google API client, token encryption, event CRUD
├── calendar-sync.ts        (279 LOC) — Sync job processing, retry logic, store/gateway interfaces
├── patient-files.ts        (345 LOC) — Deletion processing, reconciliation, store/object interfaces
├── patient-file-handlers.ts (116 LOC) — Worker entry points for cleanup and reconciliation
└── *_test.ts               (1456 LOC) — 34 tests across 6 files
```

**Correction**: 7 implementation modules (not 6 as initially stated).

### 1.3 Authentication Model

**User-facing functions**: Supabase gateway verifies JWT (`verify_jwt: true`), then handler calls `supabase.auth.getUser(token)` for the user record. No custom JWT parsing.

**Worker functions**: Shared secret via `x-worker-secret` header, constant-time comparison. Patient file workers also accept service-role bearer for local/CI.

**Authorization**: `requireClinicMember(request, roles?)` checks:
1. Bearer token present and valid
2. User exists in `clinic_members` for `SINGLE_CLINIC_ID`
3. Status is `active`
4. Role matches required roles (if specified)

### 1.4 Google Calendar Sync Architecture

**Outbox pattern**: Database triggers enqueue sync jobs → worker claims and processes → marks complete or reschedules.

```
Appointment mutation
    ↓ trigger
internal.google_calendar_sync_jobs (outbox)
    ↓ claim_google_calendar_sync_jobs (worker RPC)
processSyncJobs() (Edge Function)
    ↓ getAccessToken()
    ↓ upsertGoogleEvent() / deleteGoogleEvent()
    ↓ complete_google_calendar_sync_job
appointments.google_sync_revision updated
```

**Key invariants**:
- Revision-based deduplication: stale jobs deleted when `appointment.google_sync_revision > job.revision`
- Worker fencing: `worker_token` from claim RPC, required for all completion RPCs
- Exponential backoff: 15s → 30s → 1m → ... → 1h max, with jitter
- Max 8 attempts before permanent failure
- Transient failures (408, 429, 5xx) retried; auth failures (invalid_grant) marked permanent

**Token security**: AES-GCM encryption with 32-byte key from `GOOGLE_TOKEN_ENCRYPTION_KEY` env. 12-byte random IV per encryption. Refresh tokens never logged or exposed in responses.

### 1.5 Patient File Lifecycle

**Reservation → Upload → Staged → Finalized**:
1. `reserve_patient_file` creates row with `upload_status = 'reserved'`
2. Client uploads to Storage
3. `mark_patient_file_staged` verifies object exists, updates status
4. `finalize_patient_file` marks ready for clinical use

**Deletion**:
1. `request_patient_file_deletion` marks `deletion_pending`
2. `claim_patient_file_deletion_jobs` claims with lease fencing
3. `processDeletionJobs` removes Storage objects (bounded concurrency: 4 workers)
4. `complete_patient_file_deletion` removes metadata row

**Reconciliation**:
- Expired reservations (reserved but never uploaded after grace period)
- Orphaned objects (Storage objects without metadata rows)
- Missing objects (metadata rows without Storage objects)
- Dry-run by default; `apply=true` enqueues deletion jobs

### 1.6 Administrative Protocol

**Three-phase staff provisioning**:
1. `admin_prepare_staff` — reserves in `internal.staff_provisioning`, returns claim ID
2. Edge Function invites user via `auth.admin.inviteUserByEmail` (if no existing Auth account)
3. `admin_finish_staff` — completes reservation, creates `clinic_members` row, marks request approved

**Transaction safety**:
- `internal.lock_administrative_clinic()` — locks clinic row
- `internal.lock_clinic_actor(actor, target, admin)` — locks both member rows, verifies actor authority
- Custom SQLSTATE codes: `PT400` (bad request), `PT403` (forbidden), `PT404` (not found), `PT409` (conflict)
- Edge Function maps these to HTTP 400/403/404/409

**Audit logging**: All administrative actions logged via `internal.log_audit_event` with actor, role, action, table, target ID, and JSONB context.

---

## 2. Findings

### 2.1 Strengths

**Deep modules**: `calendar-sync.ts` and `patient-files.ts` expose small interfaces (`processSyncJobs`, `processDeletionJobs`, `reconcilePatientFiles`) with substantial implementation behind them. Store/gateway interfaces enable testing without Supabase.

**Seam discipline**: Authentication, CORS, and error handling live in exactly one place (`clinic-edge.ts`). No duplication across functions.

**Testability**: All shared modules accept dependencies via interfaces. 34 Deno tests cover sync logic, file processing, security, and CORS. Tests use in-memory fakes, not mocks.

**Security posture**:
- Refresh tokens encrypted at rest (AES-GCM)
- Worker secrets compared in constant time
- Service client uses `service_role` key; anon client only for `auth.getUser`
- Administrative RPCs restricted to `service_role` (not `authenticated`)
- Sensitive fields redacted in logs

**Idempotency**: Provisioning reservation pattern handles invite retries. Sync job revision deduplication prevents duplicate Google API calls.

### 2.2 Gaps and Risks

#### G-01: ~~No OAuth state expiration enforcement~~ [RESOLVED]

**Correction**: The effective RPC definition (`consume_google_calendar_oauth_state` in migration `20261209112826`) **does** enforce expiration with `WHERE expires_at > now()`. The audit incorrectly referenced an older migration.

**Evidence**: `supabase/migrations/20261209112826_internal_google_calendar_sync_and_indexes.sql` line 17: `and s.expires_at > now()`

**Status**: No action required. OAuth state expiration is correctly enforced.

#### G-02: Worker secret fallback to service-role key [LOW]

`patient-file-handlers.ts:30-41` accepts either `x-worker-secret` or a service-role bearer token. This is intentional for local/CI but widens the attack surface in production.

**Evidence**: `isAuthorizedWorker` checks both secrets. The Google Calendar worker (`handlers.ts:277-284`) only accepts `x-worker-secret`.

**Risk**: If a service-role token leaks, it can invoke patient file workers. The Google Calendar worker is more restrictive.

**Recommendation**: Document the rationale. Consider removing the service-role fallback in production by checking `Deno.env.get("SUPABASE_URL")` for localhost.

#### G-03: No rate limiting on `google-calendar-retry` [LOW]

`handlers.retryAppointment` allows any clinic member to enqueue sync retries. A malicious or confused user could enqueue many jobs.

**Evidence**: `handlers.ts:226-264` has no rate limiting. The `retry_google_calendar_sync` RPC may have its own guards, but the Edge Function does not.

**Risk**: Resource exhaustion via repeated retry requests.

**Recommendation**: Add a per-user rate limit (e.g., 5 retries per minute) or verify the RPC enforces one.

#### G-04: `getGoogleEvent` is dead code [LOW]

`google-calendar.ts:217-236` defines `getGoogleEvent` but it is never called. The sync worker uses `upsertGoogleEvent` which does an insert-or-update without a prior GET.

**Evidence**: `grep -r getGoogleEvent supabase/functions` returns only the definition and its test.

**Risk**: Dead code increases maintenance burden.

**Recommendation**: Delete `getGoogleEvent` and its test.

#### G-05: No backfill for existing appointments on Google Calendar connect [LOW]

When a clinic first connects Google Calendar, existing appointments are not synced. Only new mutations trigger sync jobs.

**Evidence**: `handlers.callback` upserts the connection but does not enqueue sync jobs for existing appointments.

**Risk**: Users may expect existing appointments to appear in Google Calendar immediately after connecting.

**Recommendation**: Document this as intentional (opt-in feature) or add a backfill RPC.

#### G-06: Orphaned sync jobs on disconnect [LOW]

When a clinic disconnects Google Calendar, pending sync jobs are not cancelled. They will fail with "Google Calendar is not connected" and be marked as failed after 8 attempts.

**Evidence**: `handlers.disconnect` deletes the connection but does not clear `internal.google_calendar_sync_jobs`.

**Risk**: Wasted worker invocations and error logs.

**Recommendation**: On disconnect, delete or mark as cancelled all pending sync jobs.

#### G-07: No circuit breaker for Google API failures [LOW]

If Google Calendar is down, the worker will retry each job 8 times with exponential backoff, potentially hammering the API.

**Evidence**: `calendar-sync.ts:90-148` processes all claimed jobs sequentially. No circuit breaker or global failure tracking.

**Risk**: Rate limiting by Google, wasted resources.

**Recommendation**: Add a circuit breaker: if N consecutive jobs fail with 5xx, stop processing and wait.

#### G-08: Patient file reconciliation is not scheduled [MEDIUM]

The reconciliation function exists but is not invoked by a cron job or scheduler. Orphaned objects and expired reservations accumulate.

**Evidence**: `deploy-edge-functions.sh` deploys `patient-file-reconciliation` but no cron configuration exists.

**Risk**: Storage costs grow from orphaned objects; expired reservations block new uploads.

**Recommendation**: Add a Supabase cron job or external scheduler to invoke reconciliation daily.

#### G-09: No metrics or alerting [MEDIUM]

There is no visibility into sync success rates, worker invocation frequency, or reconciliation findings.

**Evidence**: `logEvent` writes to stdout but there is no aggregation, dashboard, or alerting.

**Risk**: Failures go unnoticed until users report missing calendar events or files.

**Recommendation**: Emit structured metrics (e.g., sync success/failure counts) and integrate with a monitoring system.

#### G-10: `SINGLE_CLINIC_ID` hardcoded [LOW]

`clinic-edge.ts:4` hardcodes the clinic ID. This is intentional for a single-tenant system but makes multi-tenancy impossible without refactoring.

**Evidence**: `SINGLE_CLINIC_ID` used in `requireClinicMember`, `handlers.callback`, and administrative RPCs.

**Risk**: Cannot support multiple clinics without significant refactoring.

**Recommendation**: Document this as intentional. If multi-tenancy is needed, extract to a configuration value.

### 2.3 Test Coverage

**Current**: 34 Deno tests across 6 test files (1456 LOC).

| Test File | Tests | Coverage |
|---|---|---|
| `auth-handlers_test.ts` | 5 | Staff provisioning, access request flow, error cases |
| `handlers_test.ts` | 6 | OAuth flow, sync worker, retry, disconnect |
| `calendar-sync_test.ts` | 3 | Sync job processing, retry logic, stale revision |
| `google-calendar_test.ts` | 7 | Event building, token encryption, transient failures |
| `patient-files_test.ts` | 8 | Deletion processing, reconciliation, concurrency |
| `security_test.ts` | 5 | CORS, state hashing, token encryption, log redaction |
| **Total** | **34** | |

**Note**: The review correctly identified that module-level test counts in the original audit were inconsistent. The actual count is 34 tests across 6 test files, covering 7 implementation modules.

**Gaps**:
- No integration tests for the full OAuth flow (connect → callback → status)
- No tests for the administrative protocol (approve/reject/manage-staff)
- No tests for worker authorization (secret validation, service-role fallback)
- No chaos tests (network failures, partial Storage failures)

---

## 3. Revised Implementation Plan

**Correction**: The original plan proposed isolated fixes. The review correctly identifies that Phase 9 should establish durable backend architectural standards. The plan is replaced with the following five-subphase roadmap.

### Phase 9.1: Backend Foundation and Security (Current)

**Objective**: Establish cohesive, secure, enforceable Edge Functions architecture.

**Scope**:
- Backend domain boundaries (core/infrastructure/domains/workers)
- Standardized request handling contracts
- Worker authentication hardening (remove production service-role fallback)
- OAuth security verification (already confirmed: expiration enforced)
- Typed infrastructure contracts (RPC adapters)
- Architecture enforcement (dependency checks)

**Testing**: Accompanies implementation, not deferred.

### Phase 9.2: Google Calendar Architecture

**Scope**:
- Transactional connection lifecycle (disconnect + cancel jobs atomically)
- Connection-generation fencing (prevent stale worker updates)
- Idempotency guarantees
- Worker fencing improvements
- Retry control (durable connection-level backoff, not invocation-local)

### Phase 9.3: Patient File Workers

**Scope**:
- Secure scheduling (cron or external scheduler)
- Deletion reliability improvements
- Reconciliation with conservative remediation policy
- Grace periods and active-upload protection
- Terminal-failure recovery

### Phase 9.4: Observability and Resilience

**Scope**:
- Structured operational telemetry
- Persistent backoff coordination
- Operational health monitoring
- Metrics aggregation

### Phase 9.5: Verification and Documentation

**Scope**:
- Integration tests for full flows
- Fault injection tests
- Architecture enforcement automation
- Final audit and documentation update

**Note**: Testing accompanies every subphase, not just 9.5.

---

## 4. Verification Baseline

**Current**:
- 227 Vitest tests (frontend)
- 34 Deno tests (Edge Functions)
- 160 pgTAP tests (database)
- 19 scheduling concurrency assertions
- 76 administrative concurrency assertions
- 20 auth ban compatibility assertions
- 17 Playwright e2e tests

**Total**: ~553 test cases, ~620 assertions

**Preservation rule**: No Phase 9 change may reduce this baseline. All new code must include tests.

---

## 5. Out of Scope

- Multi-tenancy support (G-10 is intentional)
- Production deployment (separate decision, requires staging verification)
- Frontend changes (Phase 9 is backend-only)
- Database schema changes beyond new RPCs for Phase 9.1

---

## 6. Next Steps

1. Review this audit and implementation plan
2. Approve Phase 9.1 (close critical gaps)
3. Implement Phase 9.1 with tests
4. Verify baseline preserved
5. Proceed to Phase 9.2 if approved

**No production deployment. No frontend changes. No schema changes beyond Phase 9.1 RPCs.**
