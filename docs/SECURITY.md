# DentalLife Security Model

## Authentication & Authorization

- **Single-Clinic, Three-Role Hierarchy**: Supabase Auth (`auth.users`) manages authentication and verified email with public self-registration disabled. `public.clinic_members` is the single authoritative source for `role` (`super_admin`, `admin`, `staff`) and `status` (`active`, `deactivated`).
- **Non-Exposed `internal` Schema**: RLS helpers (`internal.is_active_clinic_member()`, `internal.is_clinic_admin()`, `internal.is_super_admin()`), `internal.audit_logs`, and `internal.google_calendar_*` tables live in `internal`, which is not exposed through PostgREST.
- **Controlled Super-Admin Lifecycle**: `current_clinic_access()` is strictly read-only (no implicit elevation). The owner account (`cloud.dentallife@gmail.com`) is provisioned via `internal.bootstrap_super_admin(user_id, full_name)` bound to its verified `auth.users.id`. Ownership transfer uses `public.transfer_super_admin_ownership(target_user_id)` with deterministic row locking; emergency recovery uses `internal.recover_super_admin(target_user_id)` (`service_role` only).
- **Immediate Revocation**: Deactivating a member in `public.clinic_members` (and banning in Supabase Auth via `manage-staff`) immediately revokes all clinical, storage, and RPC access, even for existing JWTs.
- **Least-Privilege Grants & Column Protection**:
  - `PUBLIC` and `anon` have all table/function privileges revoked; `pg_default_acl` for `postgres` revokes default grants on new objects.
  - `authenticated` has no `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN`, or hard `DELETE` on clinical tables, and uses column-level `INSERT`/`UPDATE` grants on `appointments` (excluding `google_*` columns), `patient_files`, and `users` (`full_name`, `phone`, `designation`, `avatar_url` only).
  - `service_role` holds only the minimum grants required by Edge Functions and workers.
- **Immutable Clinical Amendments & Audit Logs**: Finalized visits are protected from direct `UPDATE` and amended via `public.amend_visit()`, recording append-only snapshots in `public.visit_revisions`. Sensitive operations are logged to append-only `internal.audit_logs` (readable by admins via `public.get_audit_logs()`).

Frontend capabilities are a UI policy derived from a recognized role on an active clinic membership. The backend independently enforces current membership and resource rules with RLS, grants, RPCs and Edge Functions. A signed-in session with unresolved access or a pending, rejected, deactivated or unknown membership cannot enter the workspace. Successful access checks are scoped to the session that requested them. The current workspace reflects membership changes after its next access check, including focus or token refresh. Backend revocation applies immediately.

Admin and super-admin can review requests, provision staff and change staff status. Only super-admin can change roles or change another admin's status. The staff-management workflow protects the super-admin account and the caller's own membership. Profile changes are scoped to the authenticated user. The [Phase 6 report](../PHASE_06_REPORT.md#backend-security-findings) records transaction boundaries that need separate backend work.

## Private Storage

- `patient-files` (private, 10 MiB limit, JPEG/PNG/WebP/PDF) and `user-avatars` (private, 2 MiB limit, JPEG/PNG/WebP) enforce bucket-level size and MIME allowlists.
- `storage.objects` policies validate safe UUID-regex-guarded `{patient_id}/{uuid}.{ext}` paths against non-archived `public.patients` and bind reads to `public.patient_files`.
- Staff may remove only their own `staged` uploads via `public.delete_own_unfinalized_patient_file()`; archival and deletion of finalized files are restricted to `admin`/`super_admin`.

## Google Calendar Credentials & Sync

- `internal.google_calendar_connections`, `internal.google_calendar_oauth_states`, and `internal.google_calendar_sync_jobs` have RLS enabled, zero client grants, and are accessed only via `service_role`-only RPCs.
- OAuth state tokens are SHA-256 hashed, bound to user and operation, expire in 10 minutes, and are consumed atomically. Refresh tokens are AES-256-GCM encrypted.
- Sync jobs use `FOR UPDATE SKIP LOCKED`, `worker_token` lease fencing, revision guards, and bounded exponential backoff with jitter.
- Calendar events contain only generic titles (`Dental appointment`), clinic text, appointment times, and patient email (no clinical notes or diagnoses).
