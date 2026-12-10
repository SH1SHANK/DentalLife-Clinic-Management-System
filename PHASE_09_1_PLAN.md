# Phase 9.1 Implementation Plan: Backend Foundation & Security

**Branch**: `codex/phase-09-edge-functions-architecture`
**Start Date**: 2026-12-10
**Status**: In Progress

---

## Section 1: Verified Baseline

### 1.1 Current State

**Commit**: `9b38549` (Phase 9 audit corrections)
**Branch**: `codex/phase-09-edge-functions-architecture`
**Base**: `main` at `1f0c08b` (Phase 8 merged)

### 1.2 Edge Function Inventory

**14 entry points**:
1. `submit-access-request` — Public access request submission (rate-limited)
2. `list-access-requests` — Admin: list all access requests
3. `approve-access-request` — Admin: approve and provision staff
4. `reject-access-request` — Admin: reject access request
5. `manage-staff` — Admin: staff directory and role changes
6. `complete-account-setup` — Member: complete profile after invite
7. `google-calendar-connect` — Admin: initiate OAuth flow
8. `google-calendar-callback` — OAuth callback (state-verified)
9. `google-calendar-disconnect` — Admin: revoke and delete connection
10. `google-calendar-status` — Admin: check connection status
11. `google-calendar-retry` — Member: retry failed sync
12. `google-calendar-worker` — Worker: process sync jobs (secret-authenticated)
13. `patient-file-cleanup` — Worker: process deletion jobs (secret-authenticated)
14. `patient-file-reconciliation` — Worker: detect orphans (secret-authenticated)

### 1.3 Shared Module Inventory

**7 implementation modules** (1456 LOC tests):
1. `clinic-edge.ts` (215 LOC) — Core: CORS, auth, service client, logging
2. `auth-handlers.ts` (418 LOC) — Access requests, staff provisioning
3. `handlers.ts` (309 LOC) — Google Calendar OAuth, status, worker
4. `google-calendar.ts` (307 LOC) — Google API, token encryption
5. `calendar-sync.ts` (279 LOC) — Sync job processing, retry
6. `patient-files.ts` (345 LOC) — Deletion, reconciliation
7. `patient-file-handlers.ts` (116 LOC) — Worker entry points

### 1.4 RPC Dependency Inventory

**23 RPCs called from Edge Functions**:

**Administrative** (service_role only):
- `admin_prepare_staff` — Reserve staff provisioning
- `admin_finish_staff` — Complete provisioning
- `admin_change_staff` — Role/status changes
- `admin_reject_access_request` — Reject request
- `complete_account_setup_tx` — Complete profile
- `list_clinic_directory_service` — List members

**Google Calendar** (service_role only):
- `create_google_calendar_oauth_state` — Create OAuth state
- `consume_google_calendar_oauth_state` — Consume state (enforces expiration)
- `get_google_calendar_connection` — Get connection (with/without secret)
- `delete_google_calendar_connection` — Delete connection
- `mark_google_calendar_connection_expired` — Mark expired
- `retry_google_calendar_sync` — Retry failed sync
- `claim_google_calendar_sync_jobs` — Claim jobs (worker)
- `complete_google_calendar_sync_job` — Mark complete (worker)
- `reschedule_google_calendar_sync_job` — Reschedule (worker)
- `fail_google_calendar_sync_job` — Mark failed (worker)
- `drop_stale_google_calendar_sync_job` — Drop stale (worker)

**Patient Files** (service_role only):
- `claim_patient_file_deletion_jobs` — Claim deletion jobs (worker)
- `complete_patient_file_deletion` — Mark complete (worker)
- `fail_patient_file_deletion_job` — Mark failed (worker)
- `list_expired_patient_file_reservations` — List expired (reconciliation)
- `list_patient_files_for_integrity` — List for integrity check
- `find_patient_file_paths` — Find known paths
- `enqueue_orphaned_patient_file_deletion` — Enqueue orphan

### 1.5 Environment Variables

**12 required**:
- `SUPABASE_URL` — Supabase project URL
- `SUPABASE_ANON_KEY` — Anon key (for auth.getUser)
- `SUPABASE_SERVICE_ROLE_KEY` — Service role key (for admin operations)
- `DENTALLIFE_APP_URL` — Frontend URL (for CORS and redirects)
- `DENTALLIFE_ALLOWED_ORIGINS` — Additional CORS origins (optional)
- `GOOGLE_CLIENT_ID` — Google OAuth client ID
- `GOOGLE_CLIENT_SECRET` — Google OAuth client secret
- `GOOGLE_REDIRECT_URI` — Google OAuth redirect URI
- `GOOGLE_CALENDAR_ACCOUNT_EMAIL` — Clinic Google account email
- `GOOGLE_TOKEN_ENCRYPTION_KEY` — AES-GCM 32-byte key for refresh tokens
- `GOOGLE_SYNC_WORKER_SECRET` — Worker authentication secret
- `PATIENT_FILE_WORKER_SECRET` — Patient file worker secret

### 1.6 Authentication Mechanisms

**User-facing functions** (11):
- Gateway verifies JWT (`verify_jwt: true`)
- Handler calls `supabase.auth.getUser(token)`
- `requireClinicMember(request, roles?)` checks membership and role

**Worker functions** (3):
- `google-calendar-worker`: `x-worker-secret` header (constant-time)
- `patient-file-cleanup`: `x-worker-secret` OR service-role bearer (local/CI fallback)
- `patient-file-reconciliation`: `x-worker-secret` OR service-role bearer (local/CI fallback)

**Public functions** (1):
- `submit-access-request`: No auth, rate-limited (20 per 5 minutes)

**OAuth callback** (1):
- `google-calendar-callback`: State verification, no JWT

### 1.7 Verified Security Posture

**OAuth state expiration**: ✅ Confirmed enforced in `consume_google_calendar_oauth_state` (migration `20261209112826` line 17: `WHERE expires_at > now()`)

**Token encryption**: ✅ AES-GCM with 32-byte key, 12-byte random IV

**Worker authentication**: ⚠️ Patient file workers accept service-role fallback (G-02, to be addressed in 9.1)

**Administrative RPCs**: ✅ Restricted to service_role only

---

## Section 2: Backend Domain Boundaries

**Status**: Not started

**Target structure**:
```
supabase/functions/_shared/
├── core/
│   ├── http.ts (CORS, preflight, json, redirect)
│   ├── auth.ts (requireClinicMember, requireClinicAdmin, requireSuperAdmin)
│   ├── validation.ts (UUID_RE, EMAIL_RE, input validation)
│   ├── errors.ts (ClinicAuthError, AdministrativeError, error translation)
│   └── logging.ts (logEvent, redaction)
├── infrastructure/
│   └── supabase.ts (serviceClient, typed RPC adapters)
├── domains/
│   ├── administration/
│   │   ├── handlers.ts (access requests, staff management)
│   │   └── provisioning.ts (three-phase staff provisioning)
│   ├── google-calendar/
│   │   ├── oauth.ts (connect, callback, disconnect, status)
│   │   ├── api.ts (Google API client, event CRUD)
│   │   └── sync.ts (job processing, retry, store/gateway)
│   └── patient-files/
│       ├── deletion.ts (cleanup worker, job processing)
│       └── reconciliation.ts (orphan detection, remediation)
└── workers/
    └── auth.ts (worker authentication, constant-time comparison)
```

**Migration strategy**:
1. Create new directory structure
2. Move code incrementally, preserving exports
3. Update entry points to import from new locations
4. Verify all tests pass after each move
5. Add architecture checks

**Preservation rules**:
- Keep deep modules (`calendar-sync.ts`, `patient-files.ts`) intact
- Keep dependency injection interfaces (`SyncJobStore`, `CleanupStore`)
- No speculative abstractions
- No arbitrary file splitting

---

## Section 3: Standardize Request Handling

**Status**: Not started

**Contract requirements**:
1. HTTP method validation (first check)
2. CORS preflight handling (second check)
3. Authentication and authorization
4. Request parsing and runtime validation
5. Typed success and error responses
6. Database error translation (PT400 → 400, PT403 → 403, etc.)
7. Request correlation identifiers (add `x-request-id`)
8. Sensitive-data redaction (already implemented in `logEvent`)

**Implementation**:
- Create `core/http.ts` with standardized handler wrapper
- Preserve existing response contracts (no breaking changes)
- Add correlation ID generation and propagation

---

## Section 4: Harden Worker Authentication

**Status**: Not started

**Changes**:
1. Consolidate worker auth into `workers/auth.ts`
2. Remove service-role fallback from patient file workers in production
3. Keep fallback for local/CI (check `SUPABASE_URL` for localhost)
4. Add comprehensive tests for missing/invalid/valid credentials

**Implementation**:
```typescript
// workers/auth.ts
export function authenticateWorker(request: Request): boolean {
  const secret = Deno.env.get("PATIENT_FILE_WORKER_SECRET")?.trim();
  const header = request.headers.get("x-worker-secret")?.trim() ?? "";
  
  if (secret && header && constantTimeEqual(header, secret)) {
    return true;
  }
  
  // Local/CI fallback: only if SUPABASE_URL is localhost
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  if (supabaseUrl.includes("localhost") || supabaseUrl.includes("127.0.0.1")) {
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
    const authorization = request.headers.get("authorization")?.trim() ?? "";
    if (serviceKey && authorization.toLowerCase().startsWith("bearer ")) {
      return constantTimeEqual(authorization.slice(7).trim(), serviceKey);
    }
  }
  
  return false;
}
```

---

## Section 5: Verify OAuth Security

**Status**: Partially complete

**Verified**:
- ✅ Cryptographically secure state generation (`crypto.randomUUID() + crypto.randomUUID()`)
- ✅ Hashed state persistence (SHA-256)
- ✅ Expiration enforcement (`expires_at > now()`)
- ✅ Atomic single-use consumption (DELETE ... RETURNING)
- ✅ Authorization revalidation (callback checks member role and status)

**To verify**:
- Clinic and initiating-user binding (check state row has user_id and clinic_id)
- Safe redirect destinations (check redirect URL validation)
- Concurrent callback and replay rejection (already atomic via DELETE)

---

## Section 6: Typed Infrastructure Contracts

**Status**: Not started

**Approach**:
1. Create `infrastructure/supabase.ts` with typed RPC adapters
2. Use generated database types where appropriate
3. Centralize error translation
4. Audit all 23 RPC invocations

**Example**:
```typescript
// infrastructure/supabase.ts
export interface GoogleCalendarSyncRPCs {
  claimJobs(limit: number): Promise<SyncJob[]>;
  completeJob(params: CompleteJobParams): Promise<void>;
  // ...
}

export function createGoogleCalendarSyncRPCs(
  admin: SupabaseClient
): GoogleCalendarSyncRPCs {
  return {
    async claimJobs(limit) {
      const { data, error } = await admin.rpc("claim_google_calendar_sync_jobs", {
        p_limit: limit,
      });
      if (error) throw translateRPCError(error);
      return (data ?? []) as SyncJob[];
    },
    // ...
  };
}
```

---

## Section 7: Verification

**Status**: Not started

**Test plan**:
- Frontend: lint, arch:check, typecheck, build, Vitest (227 tests)
- Edge Functions: Deno typecheck, Deno tests (34 tests)
- Database: pgTAP (160 tests)
- Shell suites: scheduling (19), administrative (76), auth (20)
- E2E: Playwright (17 tests)

**Baseline**: 553 test cases, 620 assertions

**New tests**:
- Worker authentication (missing/invalid/valid credentials, localhost fallback)
- Request handling contract (method validation, CORS, error translation)
- OAuth security (expired state, replay, concurrent callback)

---

## Section 8: Delivery

**Status**: Not started

**Deliverables**:
1. `PHASE_09_1_REPORT.md` with:
   - Before/after module inventory
   - Dependency architecture
   - Endpoint auth matrix
   - RPC contract inventory
   - Security findings and corrections
   - Test evidence
   - Remaining risks
   - Commit references and CI workflow

2. Updated documentation:
   - `docs/EDGE_FUNCTIONS.md`
   - `docs/SECURITY.md`
   - `docs/ARCHITECTURE.md` (backend section)

3. Logical commits, pushed branch, reviewable PR

**Stop condition**: Phase 9.1 complete. Do not begin 9.2 without approval.

---

## Progress Tracker

- [x] Section 1: Verified baseline
- [ ] Section 2: Backend domain boundaries
- [ ] Section 3: Standardize request handling
- [ ] Section 4: Harden worker authentication
- [ ] Section 5: Verify OAuth security
- [ ] Section 6: Typed infrastructure contracts
- [ ] Section 7: Verification
- [ ] Section 8: Delivery
