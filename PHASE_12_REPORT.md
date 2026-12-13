# Phase 12 Report — Radical Backend Simplification & Cloudflare R2 Integration

DentalLife is a permanently single-clinic application. Phase 12 removes
multi-tenancy, Google Calendar synchronization and Supabase Storage, and
replaces them with one authoritative `staff` table, direct appointment
invitations, and one private Cloudflare R2 bucket. The single linked
Supabase project (`ivuxbezewdyteqzeizvx`, accessed via the `supabase-alt`
MCP / Supabase CLI) is the primary database — there is no separate
production/dev split, and all changes below were applied there. Supabase
Storage buckets (2, empty) were left in place per the no-delete rule.

## Before / after counts (verified live)

| Resource | Before | After |
| --- | --- | --- |
| Tables (public + internal) | 20 (11 + 9) | 11 (8 + 3) |
| Routines (public + internal) | 36 at core-consolidation baseline | 29 (19 + 10) |
| Deployed Edge Functions | 16 | 4 |
| `pg_cron` jobs | 4 | 0 |
| Supabase Storage objects | 0 (2 buckets) | 0 (buckets retired, not deleted) |
| R2 buckets | 0 | 1 private (`dentallife-patient-files-dev`) |
| `internal.worker_telemetry` rows | 4,747 | table dropped |

## Final schema

Public tables (8): `staff` (Auth user ID PK, role
`super_admin|admin|staff`, status, profile fields, `haptics_enabled`),
`patients` (unique OP number, DOB-derived age, `legacy_age_years` /
`legacy_age_recorded_at` kept as read-only historical observations,
revision), `appointments` (`google_event_id`, `invitation_status`,
`invitation_sent_at`, `invitation_error`, `invitation_started_at`,
`invitation_account`), `visits`, `treatments`, `treatment_sessions`
(retained: preserves multi-visit treatment links and session observations;
composite FKs enforce one patient identity), `patient_files` (R2 metadata
only: `object_key` `files/<uuid>`, `upload_status`
`reserved|finalized|archived|deletion_pending|deleted`), `access_requests`.

Internal tables (3): `audit_logs` (clinical amendments live here;
`visit_amendments` is a security-invoker view over `clinical_revision`
events — the former `visit_revisions` table was empty and is gone),
`google_calendar_connections` (single encrypted clinic credential),
`google_calendar_oauth_states` (hashed, expiring, single-use OAuth state).

Removed/consolidated: `clinics`, `users` + `clinic_members` → `staff`,
`visit_revisions`, `internal.google_calendar_sync_jobs`,
`internal.patient_file_deletions`, `internal.patient_file_reconciliation_state`,
`internal.patient_save_operations` (retry safety now uses the audit-log
primary key as the operation key in `save_patient_tx`),
`internal.staff_provisioning` (invites are Auth invitations linked by
`authorize_staff`; interrupted calls retry safely), `internal.worker_telemetry`,
plus the sync/reconciliation tables from earlier phases. All `clinic_id`
columns, tenant helpers and clinic locks are gone.

## RPCs (29 routines remain)

Retained: `current_staff_access` (one authorization snapshot),
`save_patient_tx` / `set_patient_archived_tx` (atomic patient save with
operation-ID replay via `audit_logs`), `complete_appointment_with_visit`,
`amend_visit`, `change_staff`, `authorize_staff`, `reject_access_request`,
`submit_access_request`, `begin_google_invitation`,
`mark_google_calendar_connection_expired`, Google OAuth state/connection
RPCs (`create/consume_google_calendar_oauth_state`,
`upsert_google_calendar_connection`, `disconnect_google_calendar`,
`get_google_calendar_status`), `patient_file_action` (all file lifecycle
transitions, rechecking the actor), plus internal trigger/guard helpers.

Removed: `search_active_patients`, `get_dashboard_snapshot` (dashboard now
uses native PostgREST queries), `get_team_directory` (native staff +
access-request queries), `complete_my_account_setup`, `record_login_activity`
(last login syncs from Auth via trigger), `visit_history`,
`get_google_calendar_connection` (replaced by reservation-only
`begin_google_invitation`), and the sync-job claim/complete, telemetry and
file-worker RPC families. Ordinary CRUD uses the Data API under RLS.

## Edge Functions (4 deployed)

- `patient-files-r2` — presigned staging PUT, verified promotion to the
  permanent key, 60-second download URLs, archive/delete lifecycle, avatars.
- `google-calendar` — `connect` / `disconnect` / `send_invitation` /
  `cancel_invitation` actions; generic event payload (no patient name, OP
  number, diagnosis or notes), `sendUpdates=all`, stable persisted event
  IDs, ETag-conditional updates, busy/stale guards so retries cannot
  duplicate or overwrite newer edits. Appointment commits before Google is
  called; failure leaves a retryable `failed` invitation state.
- `google-calendar-callback` — the only JWT-exempt function; single-use
  hashed state, admin recheck, encrypted refresh token storage.
- `manage-staff` — access approvals and staff invitations via
  `authorize_staff`.

Deleted live + repo: `google-calendar-worker`, `google-calendar-status`,
`google-calendar-retry`, `google-calendar-connect`,
`google-calendar-disconnect`, `patient-file-cleanup`,
`patient-file-reconciliation`, `patient-file-retry-deletion`,
`operational-diagnostics`, `approve-access-request`,
`reject-access-request`, `list-access-requests`, `submit-access-request`,
`complete-account-setup`, and `_shared/handlers.ts` / `calendar-sync.ts`.
Obsolete secrets `GOOGLE_SYNC_WORKER_SECRET` and
`PATIENT_FILE_WORKER_SECRET` were unset; all 4 `pg_cron` jobs were dropped.

## Google Calendar = invitations only

PostgreSQL is authoritative. Booking commits first; with a connected
clinic account and a patient email, an event is created with the patient
as attendee. Reschedule updates the stored event; cancel deletes it and
keeps the ID until confirmed. No polling, import, queues or reconciliation.
Retry uses the stable event ID and cannot silently overwrite a newer
appointment (CAS on `updated_at` + trigger invalidation). Settings shows
only Connected / Not connected, Connect and Disconnect.

## Cloudflare R2

One private Standard bucket, opaque keys (`files/<uuid>`, avatars under
`<user-id>/<uuid>.<ext>`), server-only S3 credentials
(`@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` 3.1189.0 in Deno;
no hand-rolled signing). Flow: reserve metadata → presigned PUT to
`staging/<key>` (300s, `If-None-Match: *`) → HEAD + magic-byte/trailer
verification → copy to permanent key → finalize. Permanent deletion:
`deletion_pending` → delete final + staging objects → `deleted`
(admin-only, retryable). Bucket lifecycle expires `staging/` after 1 day
and aborts incomplete multiparts after 7 days (already configured; verified).
No public URLs, no Supabase Storage APIs anywhere in `src/`.

## Dependencies

Adopted: `@aws-sdk/client-s3@3.1189.0`, `@aws-sdk/s3-request-presigner@3.1189.0`
(checked against current AWS docs via Context7). Removed: custom
Supabase-Storage file handlers, calendar-sync gateway/store, worker
telemetry writers, and the legacy handler bundles. Frontend gained no new
dependencies. `database.types.ts` was regenerated from the live schema.

## Migrations (all applied to the primary project)

1. `20261213172846_phase_12_radical_simplification` — staff consolidation,
   tenancy removal, invitation fields, telemetry/sync/file-worker removal.
2. `20261213181245_staff` — staff constraints/grants, Auth identity sync,
   admin-locked staff transactions.
3. `20261213181303_clinical` — native-query clinical model, age columns
   renamed to `legacy_*`, audit-keyed save replay, `visit_amendments` view.
4. `20261213181315_invitations` — invitation reservation/race guards,
   single-use OAuth state (`consumed` flag).
5. `20261213181324_files` — R2 file lifecycle hardening, `patient_file_action`.

Repo-side, the never-applied Phase 10 migration files were removed (they
were never in the linked project's history; do not replay them). Patient
rows (12), the single staff identity and all clinical history were
preserved; patient files and storage objects were 0 before and after.

## Frontend

Native PostgREST for dashboard/team/patients/appointments; invitation
status + Retry in appointment details; simplified Google settings;
presigned upload with progress and confirmed promotion (avatars now call
`avatar_confirm` before `avatar_url` is written);
`canDeletePatientFile` restored to owner-for-reserved /
capability-for-finalized semantics. `typecheck` and `arch:check` pass.
Frontend identifier names such as `ClinicRole` remain as cosmetic aliases
only — no tenant logic exists.

## Cutover requirements (remaining manual steps)

1. None for the linked primary project: migrations applied, 4 functions
   deployed, 14 legacy functions deleted, R2 secrets set, types regenerated.
2. An administrator connects the clinic Google account in Settings
   (Google OAuth secrets already exist; no connection row yet).
3. Retire the two empty Supabase Storage buckets manually when ready.
4. Deploy the frontend build from this branch when ready (not merged/deployed).

## Limitations / unverified

- The R2 copy-destination precondition header (`cf-copy-destination-if-none-match`)
  is code-reviewed but not exercised against a live race; final keys are
  fresh UUIDs that are never reused, so overwrite requires a UUID collision.
- Google `If-Match` uses the event resource `etag` field; no calendar is
  connected on this project yet, so no live Google call has been made.
- Playwright e2e helpers still create memberships in the pre-Phase-12
  two-table shape (`users` + `clinic_members`); the suite was not run per
  phase rules and needs a dedicated update. Unit/integration MSW mocks were
  updated to the new contracts.
- A hard-coded fallback clinic Google email remains as an env-overridable
  deployment constant (`GOOGLE_CALENDAR_ACCOUNT_EMAIL` wins when set).

## Commit

Implementation commit: `b4d4da9` on `feat/post-phase-11-work`
("feat(phase12): radical backend simplification, single-clinic staff, R2 storage");
this report is finalized in the following documentation commit. Not merged,
not deployed.
