# Phase 13.6.2 Report — Clinical Integrity & Operational Hardening

Acted on `PRODUCTION_READINESS_AUDIT.md` (commit `d21bd66`). No deployment,
no merge. Production clinical records were not created or modified during
verification (negative-path probes only — see Batch D).

## Batch A — Clinical mutation integrity (done, migration applied)

Trace findings:

- **Appointments:** the only legitimate writes were the adapter's direct
  `.insert()` / `.update()` (save + status transition), secured by
  column-level INSERT/UPDATE grants for `authenticated` plus
  `staff_add`/`staff_edit` policies. A direct PostgREST caller could bypass
  the frontend's `updated_at` version filter.
- **Treatments/treatment_sessions:** column INSERT grants (and UPDATE on
  `treatments.status`) existed, but the corresponding frontend write
  functions (`recordTreatmentDraft`, `updateTreatmentStatus`,
  `recordTreatmentSession`) have **no production callers** — treatments are
  created inside `save_patient_tx`; sessions/status changes were never wired
  into any UI.

Changes:

- New SECURITY DEFINER RPCs (migration `20261213214725_harden_direct_writes`,
  applied to the primary project): `save_appointment_tx` (staff check,
  archived-patient guard, row lock, scheduled-only edit, optimistic
  `updated_at` check) and `transition_appointment_status` (staff check,
  scheduled-only, version check, completed/no_show/cancelled only).
  Both `search_path=''`, EXECUTE to `authenticated` only.
- Frontend adapter now calls these RPCs; PT409 maps to the existing
  stale-appointment handling; the 23P01 overlap path is unchanged.
- **Direct-write revocation:** INSERT/UPDATE column grants on
  `appointments`, `treatments`, `treatment_sessions` revoked from
  `authenticated`; `staff_add`/`staff_edit` write policies dropped.
  Remaining policies are SELECT-only (+ staff profile edit, already
  column-scoped). Service-role Edge Function writes are unaffected.
- Dead treatment write paths removed from the frontend adapter/exports
  (list/read paths and `toTreatmentSaveRows` — the live `save_patient_tx`
  path — retained); unit tests updated to the surviving contract.
- Generated types gained both RPC signatures.

Verification (authenticated session, negative paths only): direct
`POST /appointments` → **403 permission denied**;
`save_appointment_tx` with a nonexistent patient → **409 PT409 Patient
unavailable**; `transition_appointment_status` on a nonexistent appointment
→ **409 PT409**; both RPCs as `anon` → **401 permission denied**. No rows
were created. Successful-path booking remains to be exercised at first
real use (creating a record solely for verification was out of bounds);
the RPCs mirror the previously working adapter semantics and types.

Limitation documented: appointments explicitly completed without a visit
cannot be distinguished in data from those merely completed — there is no
"documentation not required" flag. The removed Needs-attention surfacing
means completed-without-documentation now surfaces only via the selected
appointment's Record visit action, which is the deliberate resolution path.

## Batch B — Recovery (implemented; activation blocked on operator decisions)

- `scripts/backup.sh`: encrypted (AES-256, PBKDF2) custom-format pg_dump
  covering `auth` + `public` + `internal` schemas (identities, clinical
  data, audit history, constraints/policies/functions), optional upload to
  a **separate** R2 backup bucket, local 7-day pruning. Falls back to a
  pinned `postgres:17-alpine` container when `pg_dump` is absent.
- `.github/workflows/backup.yml`: daily 00:00 IST + manual dispatch;
  uploads to the backup bucket via S3-compatible R2 credentials.
- `docs/RECOVERY_RUNBOOK.md`: DB loss, file loss, coordinated recovery,
  super-admin/dashboard/Google/secret recovery, RPO 24h / RTO 4h targets,
  verified-vs-theoretical table. R2 guidance follows current Cloudflare
  docs (Context7): no S3 versioning — protection is a separate backup
  bucket copy (+ optional bucket locks, documented trade-off).

**Blocked items requiring explicit operator decisions (not performed):**
creating the `dentallife-backups` bucket (ideally in a separate Cloudflare
account) with a 35-day lifecycle rule; minting backup-scoped R2 credentials;
setting the six GitHub secrets; enabling the daily finalized-file copy;
and authorizing an isolated restore exercise. The scheduled workflow
warns and skips until secrets exist — deliberate, not silent success.
**Backups are therefore not yet recoverable and the system is not declared
ready for real patient data.**

## Batch C — Release engineering (done)

- `.github/workflows/ci.yml`: pinned Node from `.nvmrc`, `npm ci`,
  typecheck, arch:check, one production build (precache validation
  included). No tests, no deploy job. (Why CI was missing: no workflows
  existed in the repo at audit time — earlier phases' gates were local
  scripts only; this restores them as a pipeline without test suites.)
- `public/_headers`: CSP added in **report-only** mode scoped to actual
  dependencies (Supabase REST/WSS on the project ref, R2 presigned hosts,
  self/data/blob images, inline styles only); no reporting endpoint and no
  wildcards beyond the two service host patterns. Existing
  nosniff/referrer/frame headers preserved. HSTS remains domain-level
  (not set here — confirm at the apex domain before enabling preload).
- `docs/RELEASE_PROCEDURE.md`: clean-commit discipline (clean tree, fresh
  build, `--commit-dirty=false` with commit hash, Ardia inspection,
  recorded rollback target, additive-migration compatibility note).
- Production configuration verified: Pages production branch and rollback
  deployment `2a615fcb`, 4 ACTIVE Edge Functions (JWT enforced except the
  intentionally public, quota-checked access-request function), private R2
  bucket with 60s/300s presigned URLs, auth redirect/CORS allowlists in
  Edge shared code, deep-link SPA behaviour live-verified.

## Batch D — Integrated acceptance

Ardia (fresh tabs only; concurrent manual session tabs untouched):
Today renders with the shared TimeGrid; New Appointment dialog opens and
closes cleanly; RPC negative probes above exercised the authenticated
booking/transition paths with zero writes. Independent-visit semantics
were production-verified in the prior change (still undeployed — the
workflow correction remains **implemented, deployment pending**).

## Remaining blockers for real patient data

1. Activate backups (bucket, secrets, file-copy job) and **demonstrate an
   isolated restore** (explicit authorization required).
2. Deploy HEAD via the new release procedure and inspect production
   (workflow correction cannot be considered resolved in production until
   then).
3. Document/confirm super-admin recovery custody (runbook prepared;
   owner action outstanding).
4. Promote CSP from report-only after a clean observation period.

## Commits

Migration applied: `20261213214725_harden_direct_writes`. Implementation
and docs committed on `feat/post-phase-11-work` (see git log for `13.6.2`
subjects). Not merged, not deployed.
