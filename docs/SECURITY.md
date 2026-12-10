# DentalLife Security Model

## Authentication & Authorization

- **Single-Clinic, Three-Role Hierarchy**: Supabase Auth (`auth.users`) manages authentication and verified email with public self-registration disabled. `public.clinic_members` is the single authoritative source for `role` (`super_admin`, `admin`, `staff`) and `status` (`active`, `deactivated`).
- **Non-Exposed `internal` Schema**: RLS helpers (`internal.is_active_clinic_member()`, `internal.is_clinic_admin()`, `internal.is_super_admin()`), `internal.audit_logs`, and `internal.google_calendar_*` tables live in `internal`, which is not exposed through PostgREST.
- **Controlled Super-Admin Lifecycle**: `current_clinic_access()` is strictly read-only (no implicit elevation). The owner account (`cloud.dentallife@gmail.com`) is provisioned via `internal.bootstrap_super_admin(user_id, full_name)` bound to its verified `auth.users.id`. Ownership transfer uses `public.transfer_super_admin_ownership(target_user_id)` with deterministic row locking; emergency recovery uses `internal.recover_super_admin(target_user_id)` (`service_role` only).
- **Immediate Revocation**: A committed deactivation changes clinic membership and the Auth ban together. Membership checks revoke clinical, storage and RPC access for existing JWTs.
- **Least-Privilege Grants & Column Protection**:
  - `PUBLIC` and `anon` have all table/function privileges revoked; `pg_default_acl` for `postgres` revokes default grants on new objects.
  - `authenticated` has no `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN`, or hard `DELETE` on clinical tables, and uses column-level `INSERT`/`UPDATE` grants on `appointments` (excluding `google_*` columns), `patient_files`, and `users` (`full_name`, `phone`, `designation`, `avatar_url` only).
  - `service_role` holds only the minimum grants required by Edge Functions and workers.
- **Immutable Clinical Amendments & Audit Logs**: Finalized visits are protected from direct `UPDATE` and amended via `public.amend_visit()`, recording append-only snapshots in `public.visit_revisions`. Sensitive operations are logged to append-only `internal.audit_logs` (readable by admins via `public.get_audit_logs()`).

Frontend capabilities are a UI policy derived from a recognized role on an active clinic membership. The backend independently enforces current membership and resource rules with RLS, grants, RPCs and Edge Functions. A signed-in session with unresolved access or a pending, rejected, deactivated or unknown membership cannot enter the workspace. Successful access checks are scoped to the session that requested them. The current workspace reflects membership changes after its next access check, including focus or token refresh. Backend revocation applies immediately.

Admin and super-admin can review requests, provision staff and change staff status. Only super-admin can change roles or change another admin's status. The staff-management workflow protects the super-admin account and the caller's own membership. Profile changes are scoped to the authenticated user. The [Phase 6.1 report](../PHASE_06_REPORT.md#phase-61--administrative-concurrency) records the resolved races and verification evidence.

## Administrative writes

1. The Edge Function verifies the caller with Supabase Auth and binds that user ID to the service-role RPC. The administrative transactions lock the clinic row, then any request or reservation needed for the action. Before mutating membership they lock the caller and target memberships in UUID order, matching ownership transfer, and recheck the caller's active membership, Auth identity and role. Target checks are made under the same locks.
2. Deactivation writes membership and the Auth ban in one PostgreSQL transaction. Reactivation clears the Auth ban before making membership active within that transaction. A failure in either write aborts the whole change. There is no detached compensation that can write an older state after a newer decision. A rejected command leaves the previous committed state visible. Retry the intended action after checking current status.
3. Approval reserves the normalized email and the pending request before calling Auth. It resolves existing identities by exact email, independently of Auth list pagination. When no identity exists, a 60-second reservation lease limits concurrent invitation sends. An invitation can create an Auth identity, but clinic access starts only when the same reservation is finalized by an authorized reviewer. Finalization commits membership, the approved request and its user ID together. Rejection cancels the pending reservation and commits the rejected decision. Terminal decisions cannot be changed through review, and repeated requests for the same committed decision are idempotent.
4. If provisioning is interrupted, retry approval or staff creation for the same request or email. An existing matching identity is reused, including one created by an earlier invitation. If Auth has no identity yet, retry after the invitation lease expires. A cancelled reservation cannot grant access. Leave an unlinked Auth identity unprivileged while an authorized reviewer decides whether to approve a new request. Use the Auth administration workflow to handle expired or undelivered links. Provisioning preserves active memberships and refuses deactivated or banned identities until an authorized administrator resolves their status.
5. Audit records include the verified actor, actual role, operation, entity identifiers and state changes. They omit raw email, names, reasons and credentials. The service-role RPCs are inaccessible to anonymous and authenticated clients. Reservation rows are internal to the database.

The status transaction updates the existing `auth.users.banned_until` field used by the pinned GoTrue release. It creates no objects in the Auth schema. The forward migration checks that its owner can update that column. Reconfirm the field contract and grants on future Auth upgrades. Do not bypass the clinic transaction through the Auth dashboard for routine status changes. Before any approved rollout, drain older administrative invocations and deploy the new Edge handlers before retiring their legacy RPCs. [Supabase managed-schema restrictions](https://supabase.com/changelog/34270-restricting-access-on-auth-storage-and-realtime-schemas-on-april-21-2025)

### Verified behaviour

The following was executed against an isolated local Supabase stack and is reproducible with `./scripts/test-administrative-concurrency.sh` and `./scripts/test-auth-ban-compatibility.sh`. Neither script can target a remote project: both resolve the connection from `supabase status` and refuse a non-loopback API host.

- **RPC authorization**: The administrative RPCs authorize on the JWT claim `request.jwt.claims ->> 'role'`, not the PostgreSQL role. Only `service_role` holds `EXECUTE`; `anon` and `authenticated` receive `42501`, asserted in `supabase/tests/07_administrative_grants.sql`.
- **Auth ban enforcement** on the pinned local GoTrue release: an access token issued before deactivation is rejected with `403 user_banned`, a new password grant is refused with `400 user_banned`, and a refresh grant is refused with `400 user_banned`. Reactivation restores the password grant.
- **Ban duration precedence**: an existing shorter ban is extended to the protocol duration; an existing longer ban is preserved.
- **Audit integrity**: a repeated or no-op status command writes no audit entry. Only a real transition is recorded.
- **Concurrency**: concurrent identical deactivations, opposing status mutations in both orders, revoked reviewers, mid-flight target promotion, approval and rejection in both orders, superseded reservations, duplicate provisioning, expired leases, interrupted invitations, mismatched Auth identities and concurrent super-admin deactivation all resolve to a single committed decision. Sessions synchronize by observing `pg_locks`, not by sleeping.

### Residual risks

These are recorded, not mitigated by an executed test. Production rollout requires separate approval and staging compatibility verification.

- **Hosted Auth compatibility.** The administrative status transaction writes `auth.users.banned_until` directly and depends on the migration owner holding `UPDATE` on that column. This was verified only against the pinned local GoTrue release. Hosted control-plane behaviour, managed-schema restrictions and future Auth upgrades are unverified. Re-run the migration preflight and the ban compatibility suite in staging before any production rollout.
- **Invitation delivery.** The invitation is sent outside the decision transaction. Delivery has no exactly-once guarantee, a delayed delivery response can outlive the 60-second reservation lease, and an undelivered or expired link requires authorized email recovery through the Auth administration workflow even when membership finalization succeeds. No suite asserts delivery outside the local stack.
- **Historical approval consistency.** Approvals recorded by the previous workflow are retained. Where they carry no approved user ID, the protocol requires an active matching identity before replaying a successful decision. Historical inconsistencies are never reconciled automatically and need a separate, explicit review.
- **Authorization revalidation.** Backend revocation applies immediately, but an open workspace reflects a membership change only at its next access check, including focus or token refresh. An administrator who loses a role keeps the already rendered workspace until that check; the database, RPCs and Edge Functions refuse the next call regardless.
- **Google OAuth consent.** Live consent for Calendar was never exercised. Only the OAuth state, token encryption and worker paths are covered by the local suites.
- **Orphaned Storage objects.** There is no reconciliation job. If the Storage delete fails after a file's metadata delete commits, the object remains unreferenced; the UI reports a warning. A future maintenance task must list `storage.objects` in `patient-files` without a matching `public.patient_files` row and remove them through the Storage API.
- **Composite patient save.** A patient save is three client-orchestrated writes (patient row, treatment rows, file uploads). The database remains authoritative and each write is individually safe, but no single transaction spans them, so a mid-sequence failure can leave a saved patient with failed treatments or uploads. The UI reports each outcome and offers retries.

## Test environment isolation

Automated tests fail closed against production Supabase endpoints.

- `tests/guard/test-environment.ts` is the single policy. A Supabase URL must be an `http`/`https` loopback endpoint; any environment value naming a hosted `*.supabase.co` or `*.supabase.com` project is refused, and any Supabase-named variable must point at loopback.
- `vitest.config.ts`, `playwright.config.ts` and `tests/e2e/local-supabase.ts` apply it before a test is collected or a browser server starts. `tests/setup.ts` additionally wraps `fetch` and `XMLHttpRequest` so any non-loopback request throws, and re-wraps a stubbed transport.
- The browser suite builds through `vite.test.config.ts` into `.playwright-build` and reads environment files only from `tests/e2e/env`, so a concurrent regular build can neither overwrite its assets nor leak a production endpoint into its bundle. The regular build refuses to write into the test directory, and the test build refuses to write anywhere else.
- `scripts/lib/local-supabase.sh` refuses a hosted project and any non-loopback API or database host. Playwright fixture cleanup runs through the container the suite resolved rather than through a CLI call that `SUPABASE_DB_URL` can redirect.
- Regression coverage lives in `tests/integration/test-environment-guard.test.ts`.

## Private Storage

- `patient-files` (private, 10 MiB limit, JPEG/PNG/WebP/PDF) and `user-avatars` (private, 2 MiB limit, JPEG/PNG/WebP) enforce bucket-level size and MIME allowlists.
- `storage.objects` policies validate safe UUID-regex-guarded `{patient_id}/{uuid}.{ext}` paths against non-archived `public.patients` and bind reads to `public.patient_files`.
- Staff may remove only their own `staged` uploads via `public.delete_own_unfinalized_patient_file()`; archival and deletion of finalized files are restricted to `admin`/`super_admin`.
- The client deletes a file metadata-first: `delete_own_unfinalized_patient_file` / `delete_patient_file_admin` authorizes, audits and removes the row, then the returned authoritative `storage_path` is used to remove the object. An unauthorized or illegal delete therefore never touches Storage, and a metadata row can no longer outlive its object. A Storage cleanup failure after a committed metadata delete is reported to the operator; it leaves an unreferenced object, not a dangling record.
- Uploads insert `patient_files` rows through the database default (`finalized`). The staged → `finalize_patient_file` lifecycle exists and is exposed by the file API, but the upload workflow does not use it, so the staged ownership rule is only reachable for rows created through another path.

## Google Calendar Credentials & Sync

- `internal.google_calendar_connections`, `internal.google_calendar_oauth_states`, and `internal.google_calendar_sync_jobs` have RLS enabled and zero direct client grants. The authenticated Calendar status and retry RPCs bind the actor from `auth.uid()` and enforce the required clinic role. Worker-only RPCs retain their privileged grants.
- OAuth state tokens are SHA-256 hashed, bound to user and operation, expire in 10 minutes, and are consumed atomically. Refresh tokens are AES-256-GCM encrypted.
- Sync jobs use `FOR UPDATE SKIP LOCKED`, `worker_token` lease fencing, revision guards, and bounded exponential backoff with jitter.
- Calendar events contain only generic titles (`Dental appointment`), clinic text, appointment times, and patient email (no clinical notes or diagnoses).
