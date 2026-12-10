# Phase 9.4 — Backend Observability and Resilience Report

Date: 2026-12-10
Branch: `codex/phase-09-4-observability-resilience`
Base (`main`): `3a82035` (PR #6 merged)

## 1. Baseline Audit Summary

An inventory of all 15 existing Edge Functions, shared modules, database schedulers, and background workers identified the following concrete observability and resilience gaps:

1. **Inconsistent structured logging & correlation IDs**:
   - `_shared/clinic-edge.ts` provided `getRequestId(request)` and `logEvent(...)`, but `json(...)` generated a new UUID when `x-request-id` was absent rather than reusing a request-scoped ID, and `authErrorResponse(...)` omitted `requestId`.
   - `auth-handlers.ts` (`submitAccessRequest`, `listAccessRequests`, `approveAccessRequest`, `rejectAccessRequest`, `manageStaff`, `completeAccountSetup`) and `handlers.ts` (`connect`, `callback`, `status`, `disconnect`, `retryAppointment`) had no structured completion/duration/error-class logging.
   - `workerUnauthorizedResponse` in `_shared/workers/auth.ts` did not log unauthorized worker attempts or emit `X-Request-ID`.
2. **Scheduler-to-worker correlation & Vault observability**:
   - `internal.invoke_google_calendar_worker()`, `internal.invoke_patient_file_cleanup_worker()`, and `internal.invoke_patient_file_reconciliation_worker()` did not generate or propagate `x-request-id` headers over `net.http_post`.
   - `internal.invoke_google_calendar_worker()` still returned silently when Vault secrets were missing.
3. **No durable operational telemetry or admin diagnostics**:
   - No database-backed table or read-only diagnostic RPC existed for queue depth, oldest pending job age, expired leases, terminal failures, `pg_cron` run history, `pg_net` delivery status, or reconciliation cursor progress.
4. **Resilience inconsistencies**:
   - `calendar-sync.ts` (`createSupabaseSyncStore`) did not check `error` on `deleteJob`, `markCancelled`, `rescheduleJob`, `markFailed`, or `setBackoff` RPC calls.
   - `calendar-sync.ts` called `retryDelaySeconds(attempts)` with `jitterRatio = 0`, and `fail_patient_file_deletion_job` used deterministic exponential backoff without jitter.

## 2. Implementation Evidence

### Database Migration (`supabase/migrations/20261210180000_phase_9_4_observability_resilience.sql`)
- **`internal.worker_telemetry`**: Disposable operational telemetry table (RLS enabled, revoked from `public`, `anon`, `authenticated`), indexed on `(occurred_at desc)`, `(component, occurred_at desc)`, and `(request_id) where request_id is not null`. Kept separate from clinical `internal.audit_logs`.
- **`internal.sanitize_telemetry_metrics(jsonb)` & `public.record_worker_telemetry(...)`**: `service_role`-only writer that redacts sensitive keys (`authorization`, `apikey`, `api_key`, `token`, `secret`, `password`, `email`, `phone`, `cookie`, `credential`, `diagnosis`, `complaint`, `clinical`) before persisting.
- **Bounded retention**: `internal.prune_worker_telemetry(p_retention_days integer default 30, p_max_rows integer default 50000)` scheduled daily via `pg_cron` (`dentallife-prune-worker-telemetry`, `15 4 * * *`).
- **Scheduler correlation & Vault observability**: Updated `internal.invoke_google_calendar_worker()`, `internal.invoke_patient_file_cleanup_worker()`, and `internal.invoke_patient_file_reconciliation_worker()` to generate `x-request-id`, pass it to `net.http_post`, record `scheduler_dispatched` in `internal.worker_telemetry`, and record `scheduler_skipped_missing_vault_config` (with key names only, never secret values) when Vault secrets are missing.
- **Backoff jitter**: Updated `public.fail_patient_file_deletion_job` to add bounded `0..25%` jitter (capped at 300s).
- **Read-only admin diagnostics**: Added `public.get_operational_diagnostics(p_actor_id uuid)` (`service_role`-only, verifying active `admin`/`super_admin` in `clinic_members` + `auth.users` deletion/ban status).

### Edge Functions & Shared Modules
- **`supabase/functions/_shared/clinic-edge.ts`**: Added `elapsedMs`, `sanitizeErrorClass`, `recordTelemetry`, expanded `SENSITIVE_FIELD` redaction, and propagated `requestId` through `json` and `authErrorResponse`.
- **`supabase/functions/_shared/workers/auth.ts`**: Updated `workerUnauthorizedResponse` to log `worker_unauthorized` and include `X-Request-ID`.
- **`supabase/functions/_shared/calendar-sync.ts`**: Added `processSyncJobsDetailed`, enabled `0..25%` jitter on `retryDelaySeconds`, and enforced `if (error) throw error` on all `createSupabaseSyncStore` RPC calls.
- **`supabase/functions/_shared/handlers.ts`**, **`_shared/patient-file-handlers.ts`**, **`_shared/auth-handlers.ts`**: Standardized structured JSON logs (`request_id`, `duration_ms`, `outcome`, `error_class`) across all 16 Edge Functions and persisted worker telemetry for `google-calendar-worker`, `patient-file-cleanup`, and `patient-file-reconciliation`.
- **`supabase/functions/operational-diagnostics/index.ts`**: New JWT-authenticated, admin-only `GET` endpoint invoking `get_operational_diagnostics`.
- **`scripts/deploy-edge-functions.sh`**: Added `operational-diagnostics` deployment entry.

## 3. Operational Contracts, Alerting, and Recovery

### Structured Log Contract
Every Edge Function log line emits JSON via `logEvent`:
- `level`: `"info" | "warn" | "error"`
- `event`: snake_case operation/worker event name
- `request_id`: propagated from `x-request-id` (or generated once per request)
- `outcome`: `"ok" | "failed" | "rejected" | "backoff" | "not_connected" | "unauthorized"`
- `duration_ms`: integer elapsed milliseconds
- `error_class` (on failure): `"unauthenticated" | "forbidden" | "timeout" | "permanent_auth" | "storage_error" | "queue_unavailable" | "transient_external" | "internal_error"`

### Alerting Thresholds & Recovery Procedures
`get_operational_diagnostics` evaluates and surfaces `active_alerts`:
| Alert Code | Severity | Trigger Condition | Recovery Procedure |
| --- | --- | --- | --- |
| `MISSING_VAULT_CONFIG` | `warn` | Any required Vault secret missing (`dentallife_project_url`, `dentallife_google_worker_secret`, `dentallife_patient_file_worker_secret`) | Create missing secret(s) in Supabase Vault matching Edge Function secrets |
| `TERMINAL_DELETION_FAILURES` | `error` | `patient_file_deletions` rows with `status = 'failed'` (`>= 1`) | Inspect Storage health; invoke `POST /functions/v1/patient-file-retry-deletion` as clinic admin |
| `EXPIRED_LEASES_DETECTED` | `warn` | Jobs with `locked_until < now()` (`>= 1`) | Workers automatically reclaim expired leases on next `claim_*` run; verify worker cron is active |
| `GOOGLE_CALENDAR_EXPIRED` | `error` | `google_calendar_connections.status = 'expired'` | Clinic admin reconnects Google Calendar in `/settings` (increments `generation`) |
| `GOOGLE_CALENDAR_BACKOFF_ACTIVE` | `warn` | `google_calendar_connections.backoff_until > now()` | Transient Google outage/rate-limit; worker resumes automatically after `backoff_until` |
| `SCHEDULER_HTTP_DELIVERY_FAILED` | `warn` | `net._http_response` errors or `status_code >= 400` in last 24h (`>= 1`) | Check `net._http_response` and Edge Function logs by `request_id` |

**Alert delivery limitation**: Because the system uses existing PostgreSQL/Supabase infrastructure without external paging/monitoring services, alerts are **pull-based** via `GET /functions/v1/operational-diagnostics` (or `public.get_operational_diagnostics`) rather than push-delivered to Slack/PagerDuty/email.

## 4. Verification Results

All 637 baseline checks are preserved and 25 new Phase 9.4 checks were added (**662 total**):
- **Frontend static & tests**: `npm run lint && npm run arch:check && npm run typecheck && npm run build && npm run test:coverage` — **227/227 passed** (31 files)
- **Deno typecheck & tests**: `deno check _shared/*.ts _shared/*/*.ts */index.ts && deno task test` — **45/45 passed** (including new redaction & `sanitizeErrorClass` tests)
- **Backend architecture check**: `node scripts/check-backend-arch.mjs` — **Passed** (16 Edge Functions)
- **Migration replay & type drift**: `supabase db reset && npm run db:types:check` — **Passed** (0 diff)
- **pgTAP**: `supabase test db` — **215/215 passed** across 5 files (including 18 new checks in `supabase/tests/09_observability_resilience.sql`)
- **Administrative concurrency**: `./scripts/test-administrative-concurrency.sh` — **87/87 passed**
- **Auth ban compatibility**: `./scripts/test-auth-ban-compatibility.sh` — **20/20 passed**
- **Scheduling concurrency**: `./scripts/test-scheduling-concurrency.sh` — **19/19 passed**
- **Patient file workers integration**: `./scripts/test-patient-file-workers-integration.sh` — **32/32 passed** (including `x-request-id` correlation propagation and `/functions/v1/operational-diagnostics` authorization/non-leakage)
- **Playwright E2E**: `npm run test:e2e` — **17/17 passed**

## 5. Remaining Risks

- **Pull-based alerting**: External notification delivery (webhook/email/Slack) is not configured in this phase; administrators or external monitors must poll `/functions/v1/operational-diagnostics`.
- **Hosted Edge Runtime logs**: Local `supabase functions serve` log output and `pg_net` delivery were verified locally; hosted Supabase project secrets (`PATIENT_FILE_WORKER_SECRET`, `GOOGLE_SYNC_WORKER_SECRET`) and Vault entries must be configured before production deployment.
