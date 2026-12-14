# Recovery Runbook

Operational objectives (targets, **not yet verified** — see status table):
RPO 24h (daily backup), RTO 4h for database+files restoration by the
operator. No procedure below is marked verified until an isolated restore
exercise is explicitly authorized and performed.

Status review 2026-12-15 (release closure): the `dentallife-backups`
bucket exists (APAC, 35-day expiry lifecycle). Backup activation
(PR-02) is now blocked only on owner-held secrets entered via
`scripts/setup-backup-secrets.sh`; first backup + isolated restore
remain unexecuted until then. No third-party monitoring/analytics was
added — see Observability.

## Observability (existing infrastructure only)

- **Edge Functions:** structured, redacted JSON logs in Supabase
  (`edge_logs`); sensitive fields are masked in `_shared/clinic-edge.ts`.
- **Database/Auth:** Supabase advisors (security/performance/health)
  reviewed during the readiness programme; run `get_issues` after changes.
- **Frontend errors:** React error boundaries (app + route level) with
  reload/reset recovery; query/mutation failures surface as toasts with
  retry. No error telemetry leaves the clinic's own infrastructure, so no
  patient data can leak to a monitoring vendor.
- **Deployments:** Cloudflare Pages deployment history and build logs;
  CI runs on GitHub Actions (`.github/workflows/ci.yml`).

## What is backed up (design)

| Asset | Mechanism | Destination | Retention |
| --- | --- | --- | --- |
| PostgreSQL (auth identities, public clinical data, internal audit) | `scripts/backup.sh` — pg_dump custom format (auth+public+internal), AES-256 encrypted | Separate R2 bucket `dentallife-backups` (operator-created) via `.github/workflows/backup.yml` daily 00:00 IST | Bucket lifecycle: expire after 35 days (operator-set); local copies pruned after 7 days |
| Patient files (photos/x-rays/docs in R2) | Daily copy of finalized objects to the backup bucket (rclone/s3 sync — operator enables once bucket + scoped token exist) | Same backup bucket, `files/` prefix | 35 days |
| Code/config | Git history; Pages deployments retained by Cloudflare | GitHub + Pages rollback | Indefinite (git) |

Secrets custody: DB URL, backup passphrase, and R2 credentials live only in
the operator's password manager + GitHub Actions secrets. Never commit them.
The backup passphrase is the recovery key for encrypted dumps — losing it
equals losing the backups; store it separately from the R2 credentials.

## Blocked setup (requires operator decisions/authorisation)

1. ~~Create R2 bucket `dentallife-backups` with a 35-day lifecycle expiry
   rule on `daily/` and `files/` prefixes.~~ **Done 2026-12-15** (same
   account, APAC, 35-day expiry rule verified via wrangler). A separate
   Cloudflare account remains preferable long-term for correlated-loss
   resistance; not a release blocker.
2. Create a backup-scoped R2 API token (Object Read & Write on the backup
   bucket only).
3. Set GitHub secrets: `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE`,
   `R2_BACKUP_BUCKET`, `R2_S3_ENDPOINT`, `AWS_ACCESS_KEY_ID`,
   `AWS_SECRET_ACCESS_KEY`.
4. Daily file sync job — implemented in `.github/workflows/backup.yml`
   (syncs everything except `staging/` to `files/`); needs the read-only
   source credentials in step 3 below, otherwise it warns and skips while
   the database backup still runs.
5. Authorize an isolated restore exercise (restore into a throwaway
   Supabase project or local Postgres; never over the live primary).

Until 1–3 are done, the scheduled workflow warns and skips by design.

### Owner activation checklist (exact, Pass II WS10.2)

Secret names below are read verbatim from `.github/workflows/backup.yml`
(`env:` block) — do not rename them, and never paste values into chat,
docs, or commits.

1. **Create the backup bucket.** Cloudflare dashboard → R2 → Create bucket
   `dentallife-backups` (preferably in a separate Cloudflare account).
   Settings → Lifecycle: add rule expiring objects after 35 days for
   prefixes `daily/` and `files/`.
2. **Create two scoped R2 API tokens** (R2 → Manage API tokens):
   - *Backup-write token:* Object **Read & Write** scoped to
     `dentallife-backups` only → gives `AWS_ACCESS_KEY_ID` /
     `AWS_SECRET_ACCESS_KEY` below. (Write-only is not offered; scoping to
     this bucket alone is the containment boundary.)
   - *Source-read token:* Object **Read** scoped to
     `dentallife-patient-files-dev` only → gives
     `R2_SOURCE_ACCESS_KEY_ID` / `R2_SOURCE_SECRET_ACCESS_KEY`.
   `R2_S3_ENDPOINT` is `https://<account-id>.r2.cloudflarestorage.com`
   (from the R2 overview page).
3. **Set GitHub Actions secrets** (repo Settings → Secrets and variables →
   Actions): `SUPABASE_DB_URL` (primary database connection string —
   Session pooler or direct; keep it in the password manager too),
   `BACKUP_PASSPHRASE` (long random passphrase; store separately from the
   R2 credentials — losing it equals losing the backups),
   `R2_BACKUP_BUCKET` = `dentallife-backups`,
   `R2_S3_ENDPOINT`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`,
   `R2_SOURCE_ACCESS_KEY_ID`, `R2_SOURCE_SECRET_ACCESS_KEY`, and optionally
   `R2_SOURCE_BUCKET` (defaults to `dentallife-patient-files-dev`).
4. **Run once manually:** Actions → *Daily backup* → Run workflow.
   Expected: green run; new objects `daily/dentallife-<stamp>.dump.enc`
   and `.dump.enc.sha256` in the backup bucket, and finalized files under
   `files/` mirroring the primary bucket (no `staging/` objects).
   Red run or `::warning::` annotations = a secret is missing/mistyped —
   the log line names which stage skipped.
5. **Verify integrity:** download one `.dump.enc` + `.sha256`, run
   `sha256sum -c <file>.sha256`, then decrypt per the restore section
   below and `pg_restore --list` on a machine with PostgreSQL 17 client
   tools. A checksum mismatch means the copy is corrupt — re-run backup.
6. **Schedule is automatic** once secrets exist (daily 00:00 Asia/Kolkata,
   cron `30 18 * * *` UTC). Detect failures in the Actions tab (red run =
   failed backup that night); there is no other alerting — check at least
   weekly until the restore exercise (step 5 of the blocked list) passes.
7. **Restore exercise:** automated as the manual-dispatch
   `backup-restore-test.yml` workflow (download + checksum + decrypt +
   restore into a throwaway PostgreSQL service + production count
   comparison). Dispatch it after the first successful backup. Until it
   passes, RPO 24h / RTO 4h remain objectives, not capabilities.

## Database loss / accidental deletion

1. Stop and assess: confirm scope (snapshot time, what changed since).
2. Decrypt latest good dump: `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in dentallife-<stamp>.dump.enc -pass env:BACKUP_PASSPHRASE`.
3. Restore into a **scratch** Postgres/Supabase project first; run smoke
   checks (row counts per table, `current_staff_access` for the owner,
   latest visit/appointment sanity).
4. Cut over only with explicit approval: restore into the primary project
   (or repoint the app at the scratch project + update
   `VITE_SUPABASE_URL`/anon key build env), then re-apply any migrations
   newer than the dump from `supabase/migrations/`.
5. Reconcile R2 files (below) before reopening clinical use.

## Patient-file loss

Files are addressed by immutable keys recorded in `patient_files.object_key`.
After DB recovery: for each finalized row, confirm the object exists in the
live bucket; copy missing objects from the backup bucket `files/` prefix.
Rows in `reserved`/`deletion_pending` states are reconciled manually from
the metadata — never auto-expire finalized objects. Note: R2 has no S3
versioning; recovery depends on the separate backup-bucket copies and on
bucket locks (retention rules) if the operator later enables them —
locks block legitimate deletions during retention, so they are **not**
enabled by default.

## Account recovery

### Super Admin identity recovery (break-glass)

The clinic has exactly one `super_admin` (enforced by the
`staff_single_owner` unique index), and `change_staff` refuses to target
a `super_admin` row — there is deliberately **no in-app recovery path, no
emergency account, no master credential and no unrestricted
role-assignment function**. If the owner is locked out, recovery is a
manual, audited operation by the **Supabase project/organization owner**
(the person controlling the Supabase dashboard), never by application
code. The SQL below was rehearsed against the isolated local stack with
synthetic users (transfer transaction, credential/session revocation,
audit insert) — it has **not** been run against production.

Before any step: verify the requester's identity out-of-band by the
pre-agreed method (owner decision below), then record an audit row in
`internal.audit_logs` (`actor_id` = the affected staff id,
`actor_role` = 'super_admin', `action` = 'owner_recovery', metadata
describing the scenario). Never print secrets or tokens while doing this.

| Scenario | Procedure |
| --- | --- |
| Lost password, email intact | Normal Supabase password-reset email flow (hosted Auth), or sign in with the registered passkey |
| Lost passkey device, password intact | Sign in with password; remove the lost credential: `delete from auth.webauthn_credentials where user_id = '<uuid>';` then register a replacement passkey. All other sessions stay valid (removing a credential does not revoke sessions) |
| Compromised account (any role) | Contain first: `update auth.users set banned_until = now() + interval '100 years' where id = '<uuid>';` (or dashboard ban), revoke every session: `delete from auth.sessions where user_id = '<uuid>';` + `delete from auth.refresh_tokens where user_id = '<uuid>';`. If the account is staff/admin (not super), the super admin then deactivates via `change_staff`. Re-enable only after credentials are rotated (and passkeys re-registered) |
| Lost email mailbox (owner) | Project owner, via dashboard SQL editor: `update auth.users set email = '<new-verified-email>', email_confirmed_at = now() where id = '<uuid>';` — only after out-of-band verification of the owner at the new address. Then password reset to the new email |
| Owner lockout needing transfer | Single-transaction ownership transfer (heir must already have a confirmed Auth account and an active staff row): `begin; update public.staff set role = 'admin' where role = 'super_admin'; update public.staff set role = 'super_admin' where id = '<heir-uuid>'; commit;` — order matters (unique index). The new super admin must rotate credentials/passkeys immediately |
| Owner account compromised | Ban + session revocation (above), transfer ownership in one transaction (above) to a verified successor, then treat the old owner account as a normal admin to be deactivated via `change_staff` by the new super admin |

Owner decisions still required (document offline, store with the
organization-owner credentials in the password manager):

1. Who holds Supabase organization-owner access (named custodian + named
   deputy), protected by its own authenticator hardware key.
2. The out-of-band identity verification method for break-glass requests
   (e.g. in-person ID check + a pre-registered recovery phone call).
3. A quarterly 10-minute drill: confirm password reset arrives, confirm
   the passkey list in the profile is current, confirm dashboard access.
4. Whether to appoint a deputy `admin` for continuity (the ceiling stays
   one `super_admin`; a deputy admin cannot transfer ownership, only act
   as a known-good second operator).

- **Supabase dashboard:** organization owner email recovery (the
  break-glass custodian's own account — keep it on a hardware authenticator
  with offline backup codes).
- **Cloudflare dashboard:** account email + authenticator recovery; keep
  backup codes offline. Pages/R2 access follows account recovery.
- **Google Calendar:** the integration uses a fixed OAuth refresh token in
  Edge Function secrets. Recovery = re-run the consent flow as the clinic
  Google account and replace `GOOGLE_REFRESH_TOKEN` (see
  `docs/archive/PHASE_12_2_REPORT.md`). Revoking old token at Google ends the old grant.
- **Edge Function secrets** (`GOOGLE_*`, R2 credentials, service role is
  platform-managed): restore values from the password manager; names are
  documented in `supabase/functions/_shared/`.

## Frontend rollback

Pages → previous deployment → Rollback (see `docs/RELEASE_PROCEDURE.md`).
DB migrations are additive and are **not** reversed by frontend rollback;
the previous frontend remains compatible with the current schema.

## Verified vs theoretical

| Procedure | Status |
| --- | --- |
| Backup script produces encrypted dump | Implemented; **restore not yet demonstrated** |
| R2 file recovery copy | Designed; **not yet enabled** |
| DB restore (isolated) | **Not yet performed — requires explicit authorization** |
| Frontend rollback (Pages) | Platform capability; previous deployment retained |
| Account recovery paths | Documented; break-glass SQL rehearsed locally with synthetic users; production drill not yet performed |
