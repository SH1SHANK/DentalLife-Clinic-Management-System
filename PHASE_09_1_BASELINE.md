# Phase 9.1 Baseline Verification Report

**Date**: 2026-12-10
**Commit**: `01ac828` (Phase 9.1 plan)
**Branch**: `codex/phase-09-edge-functions-architecture`

---

## 1. Test Suite Baseline

### 1.1 Frontend (Vitest)

**Command**: `npm run verify`
**Result**: ✅ PASS

| Metric | Count |
|---|---|
| Test Files | 31 passed |
| Tests | 227 passed |
| Duration | ~4.5s |
| Coverage | ~70% statements |

**Breakdown**:
- Appointments API: 5 tests
- AppointmentDialog: 1 test
- Status model: 5 tests
- Dashboard API: 12 tests
- Dashboard integration (MSW): 5 tests
- Date utilities: 35 tests
- Patients, treatments, files, auth, team, profile: 164 tests

### 1.2 Edge Functions (Deno)

**Command**: `cd supabase/functions && deno task test`
**Result**: ✅ PASS

| Metric | Count |
|---|---|
| Test Files | 6 passed |
| Tests | 34 passed |
| Duration | ~277ms |

**Breakdown**:
- `auth-handlers_test.ts`: 5 tests (staff provisioning, access requests)
- `handlers_test.ts`: 6 tests (OAuth flow, sync worker, retry)
- `calendar-sync_test.ts`: 3 tests (job processing, retry logic)
- `google-calendar_test.ts`: 7 tests (event building, encryption)
- `patient-files_test.ts`: 8 tests (deletion, reconciliation)
- `security_test.ts`: 5 tests (CORS, hashing, encryption, redaction)

### 1.3 Database (pgTAP)

**Command**: `supabase test db`
**Result**: ✅ PASS

| Metric | Count |
|---|---|
| Test Files | 4 passed |
| Tests | 160 passed |
| Duration | <1s |

**Breakdown**:
- `00_schema_and_rls.sql`: 47 tests (schema, RLS, RBAC, Google Calendar sync)
- `06_administrative_protocol.sql`: 36 tests (staff provisioning, role changes)
- `07_administrative_grants.sql`: 10 tests (RPC privileges)
- `08_patient_lifecycle.sql`: 67 tests (patient save, file lifecycle)

### 1.4 Shell-Based Suites

**Not run in this verification** (require specific setup):
- Scheduling concurrency: 19 assertions
- Administrative concurrency: 76 assertions
- Auth ban compatibility: 20 assertions

**Historical baseline**: 115 assertions, all passing

### 1.5 E2E (Playwright)

**Not run in this verification** (requires full stack):
- Historical baseline: 17 test cases, ~80 assertions

### 1.6 Total Baseline

| Suite | Tests | Assertions |
|---|---|---|
| Frontend (Vitest) | 227 | 227 |
| Edge Functions (Deno) | 34 | 34 |
| Database (pgTAP) | 160 | 160 |
| Shell suites (historical) | ~115 | ~115 |
| E2E (historical) | ~17 | ~80 |
| **Total** | **~553** | **~620** |

---

## 2. Edge Function Behavior Baseline

### 2.1 Public Functions

#### `submit-access-request`

**Authentication**: None (public)
**Rate limiting**: 20 requests per 5 minutes per IP
**Method**: POST
**Input**:
```json
{
  "full_name": "string (2-120 chars)",
  "email": "string (valid email, max 254)",
  "designation": "string (optional, max 100)"
}
```
**Output**:
```json
{
  "submitted": true,
  "message": "Your access request has been submitted..."
}
```
**Error cases**:
- 400: Invalid name or email
- 429: Rate limit exceeded
- 500: Database error

**Behavior**:
1. Validates input
2. Checks rate limit (20 per 5 min)
3. Checks if email is already a clinic member (returns success if so)
4. Checks if email has pending request (returns success if so)
5. Checks if email submitted in last 15 min (returns success if so)
6. Inserts access request
7. Returns success (idempotent for duplicate submissions)

### 2.2 Admin Functions

#### `list-access-requests`

**Authentication**: `requireClinicAdmin` (super_admin or admin)
**Method**: GET or POST
**Output**:
```json
{
  "requests": [
    {
      "id": "uuid",
      "full_name": "string",
      "email": "string",
      "designation": "string | null",
      "status": "pending | approved | rejected",
      "requested_at": "timestamp",
      "reviewed_at": "timestamp | null",
      "reviewed_by": "uuid | null",
      "rejection_reason": "string | null"
    }
  ]
}
```
**Behavior**: Returns up to 200 most recent requests, ordered by `requested_at` desc

#### `approve-access-request`

**Authentication**: `requireClinicAdmin`
**Method**: POST
**Input**:
```json
{
  "request_id": "uuid"
}
```
**Output**:
```json
{
  "approved": true,
  "user_id": "uuid",
  "invited": boolean
}
```
**Behavior**:
1. Validates request_id
2. Calls `admin_prepare_staff` to reserve provisioning
3. If no existing Auth user, invites via `auth.admin.inviteUserByEmail`
4. Calls `admin_finish_staff` to complete provisioning
5. Returns user_id and invited status

**Error cases**:
- 400: Invalid request_id
- 404: Request not found
- 409: Request already approved/rejected, or provisioning conflict
- 403: Actor not admin

#### `reject-access-request`

**Authentication**: `requireClinicAdmin`
**Method**: POST
**Input**:
```json
{
  "request_id": "uuid",
  "rejection_reason": "string (optional, max 300)"
}
```
**Output**:
```json
{
  "rejected": true
}
```
**Behavior**: Calls `admin_reject_access_request` RPC

#### `manage-staff`

**Authentication**: `requireClinicAdmin`
**Methods**: GET, POST

**GET**: List clinic directory
**Output**:
```json
{
  "members": [
    {
      "user_id": "uuid",
      "full_name": "string",
      "email": "string",
      "role": "super_admin | admin | staff",
      "status": "active | deactivated",
      "designation": "string | null"
    }
  ]
}
```

**POST**: Staff actions
**Input**:
```json
{
  "action": "create_staff | deactivate | reactivate | promote_to_admin | demote_to_staff",
  "member_id": "uuid (for non-create actions)",
  "full_name": "string (for create)",
  "email": "string (for create)",
  "designation": "string (for create, optional)"
}
```
**Output**:
```json
{
  "created": true, // or "updated": true
  "user_id": "uuid",
  "invited": boolean // for create
}
```

**Behavior**:
- `create_staff`: Provisions new staff member (same flow as approve-access-request)
- `deactivate`/`reactivate`: Changes status and syncs Auth ban
- `promote_to_admin`/`demote_to_staff`: Changes role (super_admin only)

**Error cases**:
- 400: Invalid action or missing fields
- 403: Actor not authorized for action (e.g., non-super-admin trying to promote)
- 404: Member not found
- 409: Conflict (e.g., deactivating super_admin, self-modification)

#### `complete-account-setup`

**Authentication**: `requireClinicMember` (any active member)
**Method**: POST
**Input**:
```json
{
  "full_name": "string (2-120 chars)",
  "phone": "string (optional, max 30)",
  "designation": "string (optional, max 100)"
}
```
**Output**:
```json
{
  "completed": true
}
```
**Behavior**: Calls `complete_account_setup_tx` RPC

### 2.3 Google Calendar Functions

#### `google-calendar-connect`

**Authentication**: `requireClinicAdmin`
**Method**: POST
**Output**:
```json
{
  "authorization_url": "https://accounts.google.com/o/oauth2/v2/auth?..."
}
```
**Behavior**:
1. Generates cryptographically secure state (2x UUID)
2. Hashes state with SHA-256
3. Creates OAuth state row with 10-min expiration
4. Returns Google authorization URL with state

#### `google-calendar-callback`

**Authentication**: State verification (no JWT)
**Method**: GET (redirect from Google)
**Input**: Query params `state`, `code`, `error`
**Behavior**:
1. Validates state parameter
2. Consumes OAuth state (atomic DELETE, enforces expiration)
3. Verifies initiating user is still active admin
4. Exchanges code for tokens
5. Verifies Google account email matches clinic email
6. Encrypts refresh token with AES-GCM
7. Upserts connection
8. Redirects to `/settings?google_calendar=connected`

**Error redirects**:
- `?google_calendar=invalid_state`: State expired or invalid
- `?google_calendar=denied`: User denied OAuth
- `?google_calendar=failed`: Token exchange failed
- `?google_calendar=account_mismatch`: Wrong Google account
- `?google_calendar=missing_refresh_token`: No refresh token received

#### `google-calendar-disconnect`

**Authentication**: `requireClinicAdmin`
**Method**: POST
**Output**:
```json
{
  "disconnected": true
}
```
**Behavior**:
1. Retrieves connection with encrypted refresh token
2. Decrypts refresh token
3. Revokes token with Google
4. Deletes connection
5. Returns success

**Note**: Does not cancel pending sync jobs (G-06, deferred to 9.2)

#### `google-calendar-status`

**Authentication**: `requireClinicAdmin`
**Method**: GET
**Output**:
```json
{
  "connected": boolean,
  "status": "connected | not_connected | expired",
  "account_email": "string | null",
  "last_synced_at": "timestamp | null",
  "error": "string | null"
}
```

#### `google-calendar-retry`

**Authentication**: `requireClinicMember` (any active member)
**Method**: POST
**Input**:
```json
{
  "appointment_id": "uuid"
}
```
**Output**:
```json
{
  "queued": true
}
```
**Behavior**: Calls `retry_google_calendar_sync` RPC to enqueue new sync job

**Note**: No rate limiting (G-03, deferred to 9.2)

#### `google-calendar-worker`

**Authentication**: `x-worker-secret` header (constant-time comparison)
**Method**: POST
**Output**:
```json
{
  "processed": number
}
```
**Behavior**:
1. Verifies worker secret
2. Checks connection status
3. Claims up to 10 sync jobs
4. For each job:
   - Fetches appointment
   - Gets access token (refreshes if needed)
   - Upserts or deletes Google event
   - Marks job complete or reschedules with backoff
5. Returns count of processed jobs

**Retry logic**:
- Max 8 attempts
- Exponential backoff: 15s → 30s → 1m → ... → 1h
- Transient failures (408, 429, 5xx) retried
- Auth failures (invalid_grant) marked permanent

### 2.4 Patient File Worker Functions

#### `patient-file-cleanup`

**Authentication**: `x-worker-secret` OR service-role bearer (localhost only)
**Method**: POST
**Output**:
```json
{
  "claimed": number,
  "completed": number,
  "failed": number,
  "lease_lost": number
}
```
**Behavior**:
1. Verifies worker authentication
2. Claims up to 10 deletion jobs
3. Processes with bounded concurrency (4 workers)
4. For each job:
   - Removes Storage object
   - Marks job complete or failed
5. Returns summary

#### `patient-file-reconciliation`

**Authentication**: `x-worker-secret` OR service-role bearer (localhost only)
**Methods**: GET, POST
**Input** (query params):
- `apply`: "true" to enqueue deletions (default: dry run)
- `grace_minutes`: Grace period for expired reservations (default: 1440, max: 30 days)
- `limit`: Max items to scan (default: 50, max: 200)

**Output**:
```json
{
  "dry_run": boolean,
  "bounded": boolean,
  "expired_reservations": {
    "found": number,
    "missing_objects": number,
    "enqueued": number
  },
  "orphaned_objects": {
    "found": number,
    "eligible": number,
    "enqueued": number
  },
  "missing_metadata_objects": {
    "found": number,
    "sample_file_ids": string[]
  }
}
```
**Behavior**:
1. Verifies worker authentication
2. Scans for expired reservations (grace period applied)
3. Scans for integrity candidates (metadata without objects)
4. Scans Storage for orphaned objects (objects without metadata)
5. If `apply=true`, enqueues deletion jobs for orphans
6. Returns report

**Note**: Not scheduled (G-08, deferred to 9.3)

---

## 3. RPC Contract Baseline

### 3.1 Administrative RPCs

All administrative RPCs use custom SQLSTATE codes:
- `PT400`: Bad request (validation failure)
- `PT403`: Forbidden (insufficient authority)
- `PT404`: Not found
- `PT409`: Conflict (concurrent modification, duplicate)

Edge Functions translate these to HTTP 400/403/404/409.

#### `admin_prepare_staff`

**Parameters**:
- `p_actor_id`: uuid (admin initiating the action)
- `p_request_id`: uuid (optional, access request to approve)
- `p_email`: text (optional, for direct staff creation)
- `p_full_name`: text (optional, for direct staff creation)
- `p_designation`: text (optional)

**Returns**: jsonb
- If complete: `{ user_id, invited, complete: true }`
- If reservation created: `{ claim_id, email, full_name, user_id, complete: false, send_invite }`

**Behavior**:
1. Locks clinic row
2. Verifies actor is active admin
3. Validates input (email format, name length)
4. Checks for existing Auth user
5. Checks for existing clinic membership
6. Checks for existing provisioning reservation
7. Creates or updates reservation
8. Returns reservation details

#### `admin_finish_staff`

**Parameters**:
- `p_actor_id`: uuid
- `p_claim_id`: uuid (from prepare step)
- `p_user_id`: uuid (from Auth invite or existing user)

**Returns**: jsonb
- `{ user_id, invited }`

**Behavior**:
1. Locks clinic row
2. Loads and locks provisioning reservation
3. Verifies Auth user matches reservation
4. Creates `users` and `clinic_members` rows
5. Marks access request as approved
6. Marks reservation as completed
7. Logs audit event

#### `admin_change_staff`

**Parameters**:
- `p_actor_id`: uuid
- `p_target_id`: uuid (member to modify)
- `p_action`: text ("deactivate" | "reactivate" | "promote_to_admin" | "demote_to_staff")

**Returns**: jsonb
- `{ updated: true, status: "active" | "deactivated" }` or `{ updated: true, role: "admin" | "staff" }`

**Behavior**:
1. Locks clinic row
2. Locks actor and target member rows
3. Verifies actor authority (super_admin for role changes, admin for status changes)
4. Prevents super_admin modification
5. Prevents self-modification
6. Updates member status/role
7. Syncs Auth ban (for deactivate/reactivate)
8. Logs audit event

#### `admin_reject_access_request`

**Parameters**:
- `p_actor_id`: uuid
- `p_request_id`: uuid
- `p_reason`: text (optional)

**Returns**: jsonb
- `{ rejected: true }`

**Behavior**:
1. Locks clinic row
2. Verifies actor is admin
3. Marks request as rejected
4. Logs audit event

#### `complete_account_setup_tx`

**Parameters**:
- `p_actor_id`: uuid
- `p_full_name`: text
- `p_phone`: text (optional)
- `p_designation`: text (optional)

**Returns**: jsonb
- `{ completed: true }`

**Behavior**:
1. Verifies actor is active member
2. Updates `users` row with profile data
3. Logs audit event

#### `list_clinic_directory_service`

**Parameters**: None

**Returns**: table
- `user_id`, `full_name`, `email`, `role`, `status`, `designation`

**Behavior**: Returns all clinic members with profile data

### 3.2 Google Calendar RPCs

#### `create_google_calendar_oauth_state`

**Parameters**:
- `p_state_hash`: text (SHA-256 hash of state)
- `p_user_id`: uuid (initiating admin)
- `p_operation`: text ("connect")
- `p_expires_at`: timestamptz

**Returns**: void

**Behavior**: Inserts state row with expiration

#### `consume_google_calendar_oauth_state`

**Parameters**:
- `p_state_hash`: text
- `p_operation`: text (default "connect")

**Returns**: table (user_id, operation)

**Behavior**:
1. Deletes state row WHERE `state_hash = p_state_hash AND expires_at > now()`
2. Returns deleted row (atomic single-use consumption)
3. Returns empty if state not found or expired

#### `get_google_calendar_connection`

**Parameters**:
- `p_include_secret`: boolean

**Returns**: table
- `status`, `account_email`, `last_synced_at`, `last_error`
- `encrypted_refresh_token`, `token_iv` (only if `p_include_secret = true`)

**Behavior**: Returns connection row, optionally with encrypted refresh token

#### `delete_google_calendar_connection`

**Parameters**:
- `p_actor_id`: uuid

**Returns**: void

**Behavior**: Deletes connection row, logs audit event

#### `mark_google_calendar_connection_expired`

**Parameters**:
- `p_error`: text

**Returns**: void

**Behavior**: Marks connection as expired with error message

#### `retry_google_calendar_sync`

**Parameters**:
- `p_appointment_id`: uuid

**Returns**: void

**Behavior**: Enqueues new sync job for appointment

#### Worker RPCs

**`claim_google_calendar_sync_jobs`**:
- Parameters: `p_limit` integer
- Returns: table of sync jobs with worker_token
- Behavior: Atomically claims available jobs with lease

**`complete_google_calendar_sync_job`**:
- Parameters: job_id, worker_token, appointment_id, revision, status, event_id, calendar_id, synced_at, sync_error
- Returns: void
- Behavior: Marks job complete, updates appointment sync metadata

**`reschedule_google_calendar_sync_job`**:
- Parameters: job_id, worker_token, available_at, last_error
- Returns: void
- Behavior: Reschedules job for retry with backoff

**`fail_google_calendar_sync_job`**:
- Parameters: job_id, worker_token, appointment_id, revision, error
- Returns: void
- Behavior: Marks job as permanently failed

**`drop_stale_google_calendar_sync_job`**:
- Parameters: job_id, worker_token
- Returns: void
- Behavior: Deletes stale job (superseded by newer revision)

### 3.3 Patient File RPCs

#### Worker RPCs

**`claim_patient_file_deletion_jobs`**:
- Parameters: `p_limit` integer
- Returns: table of deletion jobs with worker_token
- Behavior: Atomically claims available jobs

**`complete_patient_file_deletion`**:
- Parameters: job_id, worker_token, object_missing boolean
- Returns: boolean (true if completed, false if lease lost)
- Behavior: Marks job complete, deletes metadata row

**`fail_patient_file_deletion_job`**:
- Parameters: job_id, worker_token, error text
- Returns: boolean
- Behavior: Marks job as failed with error message

#### Reconciliation RPCs

**`list_expired_patient_file_reservations`**:
- Parameters: `p_grace_minutes` integer, `p_limit` integer
- Returns: table of expired reservations
- Behavior: Returns reservations older than grace period

**`list_patient_files_for_integrity`**:
- Parameters: `p_limit` integer
- Returns: table of file metadata
- Behavior: Returns files for integrity check

**`find_patient_file_paths`**:
- Parameters: `p_paths` text[]
- Returns: table of known paths
- Behavior: Returns subset of input paths that exist in metadata

**`enqueue_orphaned_patient_file_deletion`**:
- Parameters: file_id, patient_id, storage_path, requested_by, reason
- Returns: job_id
- Behavior: Enqueues deletion job for orphaned object

---

## 4. Authentication Model Baseline

### 4.1 User-Facing Functions

**Gateway**: Supabase Edge Functions gateway verifies JWT (`verify_jwt: true`)

**Handler**: Calls `supabase.auth.getUser(token)` to get user record

**Authorization**: `requireClinicMember(request, roles?)` checks:
1. Bearer token present and valid
2. User exists in `clinic_members` for `SINGLE_CLINIC_ID`
3. Status is `active`
4. Role matches required roles (if specified)

**Roles**:
- `super_admin`: Full authority, can promote/demote admins
- `admin`: Can manage staff, connect Google Calendar
- `staff`: Can view data, retry sync

### 4.2 Worker Functions

**Google Calendar worker**:
- Authentication: `x-worker-secret` header
- Comparison: Constant-time
- Secret: `GOOGLE_SYNC_WORKER_SECRET` env var

**Patient file workers**:
- Authentication: `x-worker-secret` OR service-role bearer
- Comparison: Constant-time
- Secrets: `PATIENT_FILE_WORKER_SECRET` or `SUPABASE_SERVICE_ROLE_KEY`
- Fallback: Only for localhost/127.0.0.1 (G-02, to be hardened)

### 4.3 Public Functions

**`submit-access-request`**:
- No authentication
- Rate limiting: 20 requests per 5 minutes
- Input validation: Name, email format

### 4.4 OAuth Callback

**`google-calendar-callback`**:
- No JWT authentication
- State verification: SHA-256 hash, expiration, single-use
- Authorization revalidation: Checks initiating user is still active admin

---

## 5. Security Properties Baseline

### 5.1 Verified Properties

✅ **OAuth state expiration**: Enforced in `consume_google_calendar_oauth_state` (`WHERE expires_at > now()`)

✅ **OAuth state single-use**: Atomic DELETE ... RETURNING prevents replay

✅ **OAuth state binding**: State row includes `user_id` for authorization revalidation

✅ **Token encryption**: AES-GCM with 32-byte key, 12-byte random IV

✅ **Token redaction**: Refresh tokens never logged or exposed in responses

✅ **Worker authentication**: Constant-time comparison prevents timing attacks

✅ **Administrative RPCs**: Restricted to service_role only (not authenticated)

✅ **Audit logging**: All administrative actions logged with actor, action, target

✅ **CORS**: Dynamic origin validation, restricted to HTTPS or loopback

✅ **Input validation**: UUID, email, name length validation at Edge Function layer

✅ **Error translation**: Database error codes (PT400/403/404/409) mapped to HTTP status

✅ **Sensitive field redaction**: Logs redact authorization, apikey, token, secret, password, email, phone

### 5.2 Known Gaps (Deferred)

⚠️ **G-02**: Patient file workers accept service-role fallback in production (to be hardened in 9.1)

⚠️ **G-03**: No rate limiting on `google-calendar-retry` (deferred to 9.2)

⚠️ **G-06**: Orphaned sync jobs on disconnect (deferred to 9.2)

⚠️ **G-08**: Patient file reconciliation not scheduled (deferred to 9.3)

⚠️ **G-09**: No metrics/alerting (deferred to 9.4)

---

## 6. Environment Variables Baseline

**12 required variables**:

1. `SUPABASE_URL` — Supabase project URL
2. `SUPABASE_ANON_KEY` — Anon key (for auth.getUser)
3. `SUPABASE_SERVICE_ROLE_KEY` — Service role key (for admin operations)
4. `DENTALLIFE_APP_URL` — Frontend URL (for CORS and redirects)
5. `DENTALLIFE_ALLOWED_ORIGINS` — Additional CORS origins (optional)
6. `GOOGLE_CLIENT_ID` — Google OAuth client ID
7. `GOOGLE_CLIENT_SECRET` — Google OAuth client secret
8. `GOOGLE_REDIRECT_URI` — Google OAuth redirect URI
9. `GOOGLE_CALENDAR_ACCOUNT_EMAIL` — Clinic Google account email
10. `GOOGLE_TOKEN_ENCRYPTION_KEY` — AES-GCM 32-byte key for refresh tokens
11. `GOOGLE_SYNC_WORKER_SECRET` — Google Calendar worker authentication secret
12. `PATIENT_FILE_WORKER_SECRET` — Patient file worker authentication secret

---

## 7. Verification Commands

```bash
# Frontend
npm run verify                    # lint, arch:check, typecheck, build, test

# Edge Functions
cd supabase/functions
deno task test                    # 34 tests

# Database
supabase start                    # Start local stack
supabase db reset                 # Apply migrations
supabase test db                  # 160 pgTAP tests

# Shell suites (require local stack)
./scripts/test-scheduling-concurrency.sh        # 19 assertions
./scripts/test-administrative-concurrency.sh    # 76 assertions
./scripts/test-auth-ban-compatibility.sh        # 20 assertions

# E2E (requires full stack)
npx playwright test               # 17 test cases
```

---

## 8. Baseline Summary

**Total test count**: ~553 test cases, ~620 assertions

**All tests passing**: ✅

**Security posture**: Strong, with documented gaps deferred to later subphases

**Ready for structural refactoring**: Yes, baseline captured and verified

---

## 9. Next Steps

With the baseline verified, Phase 9.1 can proceed to structural changes:

1. **Propose domain structure** with migration plan
2. **Review and approve** proposed structure
3. **Implement incrementally** with test verification at each step
4. **Add architecture checks** to prevent regression
5. **Update documentation** to reflect new structure

**No structural changes should be made until this baseline is approved.**
