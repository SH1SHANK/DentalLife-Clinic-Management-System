# Phase 12.1 Report — Hardening, Simplification and Polishing

Phase 12.1 verified the Phase 12 implementation end-to-end (including a
from-scratch local migration replay), closed the remaining integration
gaps, and polished invitation/file UX. No infrastructure was added: still
no queues, workers, cron jobs or telemetry.

## Actual final counts (verified live + local replay)

| Resource | Count |
| --- | --- |
| Application tables | 11 (8 public + 3 internal) |
| Database routines | 29 (19 public + 10 internal) |
| Edge Functions (repo + deployed) | 4 |
| Scheduled jobs | 0 |
| Custom telemetry tables | 0 |
| Storage providers / R2 buckets | 1 / 1 private |
| Staff authorization sources | 1 (`public.staff`) |

Local replay: the full migration history (initial schema through
`20261213183032`) was applied from scratch on a local Supabase stack
(temporary copy with storage enabled, since Phase 12 disables it remotely)
and produced the identical schema: 11 tables, 29 routines, 0 cron jobs.
The local stack was stopped and removed afterwards; no data was copied.

## Concerns from the Phase 12 report — resolution

- **Migration not applied to a dev database** — resolved: applied to the
  primary project in Phase 12 (per operator instruction there is no
  separate production database) and now also proven by local replay.
- **Edge Function inventory (4–6 target vs 7 listed)** — resolved in
  Phase 12: exactly 4 deployed (`manage-staff`, `google-calendar`,
  `google-calendar-callback`, `patient-files-r2`); legacy seven-plus
  endpoints deleted live and in repo.
- **Interrupted invitations recoverable** — `authorize_staff` resolves by
  Auth ID (never email alone); an interrupted invite leaves either a
  retryable Auth invitation or a committed staff row. `manage-staff`
  returns a retryable conflict with a plain message.
- **Patient saves cannot duplicate** — `save_patient_tx` keeps the
  audit-log PK as the operation key, an advisory lock per operation, and
  the trimmed/case-insensitive unique OP index. New patients use the
  operation ID as their ID, so a lost-response retry returns the same row.
- **Presigned PUT reuse after finalization** — PUTs target only
  `staging/<key>` signed with `If-None-Match: *`; promotion copies to a
  fresh immutable `files/<uuid>` key. An outstanding URL cannot overwrite
  a finalized object.
- **Failed deletions retry** — `patient_files` keeps `deletion_pending`
  until R2 deletion confirms; the UI offers "Retry deletion" (admin) and
  every retry re-runs the same transition. Phase 12.1 also made
  interrupted (`reserved`) uploads visible and owner-removable through the
  same lifecycle (`20261213183032_patient_file_reserved_cleanup`, applied
  locally first, then to the primary).
- **R2 credentials/bucket/CORS** — bucket exists (Standard, private,
  lifecycle: staging/ expires after 1 day, multipart abort after 7 days);
  4 secrets set on the backend only; bucket CORS allows GET/PUT from the
  dev origins (`localhost:5173`, `127.0.0.1:5173`) with
  `Content-Type`/`Content-Length`/`If-None-Match` only. Add the production
  origin to CORS when the frontend is deployed.
- **Google concurrency/interruption** — per-appointment reservation with
  60-second busy guard, CAS on `updated_at`, trigger invalidation on
  appointment/patient-email change, stable persisted event IDs, ETag
  conditional writes. Failures leave explicit retryable states; the
  appointment itself always commits first.
- **Clinical amendments** — `amend_visit` stores the full previous row,
  actor, timestamp, reason and revision number in `internal.audit_logs`
  (no retention job touches it; cron count is 0).
- **treatment_sessions** — retained deliberately: it is the simplest
  correct representation of multi-visit treatment history (§11). Zero rows
  today does not mean the relationship is dead.
- **Generated types** — regenerated from the live schema in Phase 12;
  unchanged by 12.1 (no schema shape changes beyond one function body).
- **Cutover approval** — still required for frontend deployment; see below.

## Security review (12.1)

- RLS on all 8 public tables; patients/visits/patient_files are read-only
  through the Data API (writes only via definer RPCs).
- EXECUTE grants verified: service-only RPCs closed to anon/authenticated;
  authenticated RPCs closed to anon. The sole anon-executable definer
  function is `submit_access_request` (intentional public form, quota +
  non-enumerating response).
- Signed file URLs are never persisted (blob fetched `no-store`, in-memory
  TanStack cache with `gcTime: 0`, PWA precaches only static shell assets).
- Remaining advisor item: leaked-password protection is disabled. There is
  no MCP auth-config tool and local `config.jsonc` has drifted from remote
  (e.g. signup/MFA/Google settings), so a config push was deliberately
  avoided. **Operator action: enable it in Dashboard → Authentication →
  Password security** (one toggle; affects only new passwords).

## Frontend polishing (12.1)

- Invitation states: `No email address` / `Email address invalid` (with
  guidance), `Sending…` for stored `pending`, `Invitation requested ·
  Delivery unconfirmed`, `Cancellation requested successfully`; Retry only
  where it can succeed (valid email, scheduled/cancelled appointment).
  The `not_sent` outcome is no longer toasted as success, and the details
  dialog now derives from live query data so it shows the new status
  without reopening.
- Files: reserved (interrupted) uploads render as "Uploading…" with an
  owner Remove action and accurate confirm copy; staged rows distinguish
  Ready / Waiting / Uploading N% / Verifying / Failed; uploads are
  cancellable (AbortController → XHR abort, no automatic retry);
  `deletion_pending` gets its own icon and admins-only hint; download
  filenames are sanitized.

## Dependencies

Unchanged in 12.1: `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`
3.1189.0 (current, Deno-compatible, verified against AWS docs via Context7
in Phase 12), `google-auth-library`, `zod` v4, existing TanStack Query /
p-limit upload concurrency. Nothing adopted or removed this phase.

## Ardia inspection (actual)

- Inspected: public home, sign-in screen, and `/overview` redirect.
  No console errors, no uncaught exceptions; the only XHR on login is
  passkeys-options (200). Screenshots taken Phase 12; re-checked 12.1.
- **Not inspected: authenticated screens** (dashboard, patients, calendar,
  settings, patient files). The Ardia profile has no session for
  `localhost:5173` and no credentials were used or requested, so
  `/overview` correctly redirects to Sign in. Authenticated visual
  verification remains outstanding until an operator signs in.

## Remaining limitations / blockers

- Production frontend origin must be added to R2 CORS at deploy time.
- No Google Calendar connection exists on the primary yet; the live
  Google call path (incl. ETag from the event resource) is code-reviewed
  but unexercised until an admin connects the account in Settings.
- Playwright e2e helpers still build memberships in the pre-Phase-12
  two-table shape; suite not run per phase rules.
- Leaked-password protection toggle (above) is a dashboard step.
- The two empty Supabase Storage buckets remain (not deleted per rules).

## Production cutover requirements (approval required)

1. Add the production origin to the R2 bucket CORS policy.
2. Enable leaked-password protection (dashboard).
3. Deploy this branch's frontend; backend (migrations, 4 functions,
   secrets) is already live on the primary project.
4. Admin connects the clinic Google account in Settings.
5. Retire the empty Supabase Storage buckets manually when ready.
Rollback note: code/functions can be reverted by redeploying the previous
build; database objects removed in Phase 12 cannot be restored from the
frontend alone, and external Google/R2 operations already performed are
not reversible by a database restore.

## Commit

Implementation commit: `29bf140` on `feat/post-phase-11-work`
("feat(phase12.1): harden invitations and file lifecycle"); this report
follows in the next documentation commit. Not merged, not deployed.
