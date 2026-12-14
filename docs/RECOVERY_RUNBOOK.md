# Recovery Runbook

Operational objectives (targets, **not yet verified** — see status table):
RPO 24h (daily backup), RTO 4h for database+files restoration by the
operator. No procedure below is marked verified until an isolated restore
exercise is explicitly authorized and performed.

Status review 2026-12-14 (production-readiness Phase 7): backup activation
(PR-02) remains blocked on operator bucket/secrets; objectives above stand
as the proposal for owner approval. No third-party monitoring/analytics was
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

1. Create R2 bucket `dentallife-backups` with a 35-day lifecycle expiry rule
   on `daily/` and `files/` prefixes. Prefer a **different Cloudflare
   account** for the backup bucket to avoid correlated account loss.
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
7. **Restore exercise:** still requires explicit authorization and an
   isolated target (scratch Supabase project or local Postgres). Until it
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

- **Super-admin (single owner):** password reset via Supabase Auth email
  flow; if email access is also lost, recovery is through the Supabase
  dashboard organization owner — keep dashboard login (email + authenticator)
  in the password manager with paper backup codes stored offline. No
  emergency accounts or hardcoded credentials exist, by design.
- **Supabase dashboard:** organization owner email recovery.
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
| Account recovery paths | Documented; untested |
