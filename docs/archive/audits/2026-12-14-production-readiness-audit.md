# Production Readiness Audit — Data Integrity & Deployment

> **Superseded (2026-12-14):** maintained findings now live in
> [docs/PRODUCTION_READINESS.md](../../PRODUCTION_READINESS.md). Keep this file
> as historical evidence only.

Date: 14 Dec 2026 · Audited commit: `d21bd66` (branch `feat/post-phase-11-work`)
Method: live schema/policy/grant introspection (Supabase MCP), Cloudflare
Pages/R2 configuration review, and source/config inspection. No records were
created or modified; no tests or builds were run (per project rules).

## Verdict

| Area | Verdict |
| --- | --- |
| Data integrity | **PASS** — no defects found |
| Security posture | **PASS with advisories** (below) |
| Deployment readiness | **CONDITIONALLY READY** — deployable after a fresh build; backups must be established before real clinical data |

## 1. Data integrity — PASS

Live primary database (`ivuxbezewdyteqzeizvx`): 8 public tables
(`access_requests, appointments, patient_files, patients, staff,
treatment_sessions, treatments, visits`), `visit_amendments` as a
`security_invoker` view over `internal.audit_logs`, 12 patients / 16
appointments / 4 visits / 1 staff at audit time.

Positive evidence:

- **RLS enabled on every table.** Clinical writes are RPC-only: `patients`
  and `visits` expose SELECT to `authenticated` and no direct INSERT/UPDATE
  grants; mutations go through SECURITY DEFINER RPCs (`save_patient_tx`
  with revision checks, `complete_appointment_with_visit`, `create_visit`,
  `amend_visit`). `patient_files` writes go through `patient_file_action`.
- **RPC hardening:** all 12 public functions are `SECURITY DEFINER` with
  pinned `search_path=""`; EXECUTE granted to `authenticated` only, except
  `submit_access_request` (intentionally `anon`+`authenticated` for the
  public request form). Internal helpers (`authorize_staff`,
  `begin_google_invitation`, `patient_file_action`) are not granted to
  client roles and are invoked by Edge Functions via service role.
- **Constraints/indexes protect invariants independently of app code:**
  composite FKs tying visits/treatments/sessions to their patient,
  `visits_appointment_id_key` unique (one visit per appointment — DB-level
  duplicate protection), appointments overlap exclusion constraint
  (`tstzrange` WHERE scheduled), valid-interval/status checks,
  case-insensitive unique `lower(btrim(op_number))`, single-super-admin
  partial unique index, pending-access-request unique partial index,
  file size/type/lifecycle checks, staff role/status checks.
- **Column privileges on `staff`** restrict authenticated UPDATE to
  profile fields only (`full_name, designation, phone, avatar_url,
  haptics_enabled`) — role/status/email are not client-updatable, so no
  privilege-escalation path via PostgREST.
- **Amendment history is append-only by design:** `amend_visit` RPC +
  `internal.audit_logs` backing the `visit_amendments` view; finalized
  records cannot be silently overwritten through the API surface audited.
- **Migration parity:** 35 local migration files; remote history ends with
  `20261213204730_create_visit`, matching the local file. Generated types
  include `create_visit` (added with the migration) and the other 11 RPCs.
- **Frontend storage hygiene:** local/session storage holds only UI
  preferences (sidebar width/collapsed, calendar view mode, haptics,
  PWA-dismiss) and a per-user calendar *date* in sessionStorage. No
  clinical payloads, search terms, or the session-scoped recents
  (in-memory only) are persisted.
- **Secrets:** frontend env contains only public `VITE_SUPABASE_URL` /
  `VITE_SUPABASE_ANON_KEY`; `.env.*` is gitignored; the service-role key is
  referenced only in Edge Function shared code via environment. No
  hardcoded keys found in `src/` or `supabase/functions/`.

Advisory (accepted single-clinic trust model, not a defect): active staff
retain direct UPDATE policies on `appointments`/`treatments`/
`treatment_sessions` (guarded by `internal.staff_role()`). The frontend
always uses version-checked RPCs, and DB constraints still enforce
overlap/status/FK integrity, but a future hardening pass could revoke
direct-write grants and route everything through RPCs.

## 2. Security posture — PASS with advisories

- Edge Functions (4, all ACTIVE): JWT verification on for
  `manage-staff`, `google-calendar`, `patient-files-r2`; public only for
  `submit-access-request` (by design). CORS echoes an allowlist only.
- `submit-access-request` is quota-checked in the `submit_access_request`
  RPC (`rate_limited` outcome), zod-validated, and creates pre-confirmed
  Auth accounts that have **no staff access** until an admin approves —
  verified flow. Advisory: monitor for abuse; add Turnstile if spam appears.
- R2 bucket `dentallife-patient-files-dev` (APAC, Standard): no public
  access evidence; downloads/uploads use presigned URLs (60s / 300s expiry),
  path-validated, mime/size capped (15 MB files, 2 MB avatars).
- Password minimum is 8 chars in both app forms and the access-request
  Edge Function. Leaked-password protection remains unavailable on the
  free tier (previously accepted).
- Response headers present: `X-Content-Type-Options`, `Referrer-Policy`,
  `X-Frame-Options: DENY`. Advisory: add CSP (start report-only; must allow
  Supabase REST/WS and font origins) and consider HSTS at the domain level.
- No CI workflows exist; quality gates are local (`typecheck`, `arch:check`,
  build precache validation). Advisory: add a CI gate before deploy.

## 3. Deployment readiness — CONDITIONALLY READY

Current production deployment: `2a615fcb` (13 Dec, dirty-tree upload from
the 13.4.1 point plus 13.5 work). HEAD (`d21bd66`) has since added
13.6–13.6.1, the clinical-workflow correction, form/calendar fixes — **none
deployed yet**. The `create_visit` migration is already applied remotely;
it is additive and the deployed frontend does not reference it, so there is
no version-skew hazard today, but frontend and DB should be brought to the
same commit in one deploy step.

Verified good:

- Pages project production branch is `feat/post-phase-11-work`; latest
  deployment succeeded; rollback target (`2a615fcb`) remains available.
- Deep-link SPA routing works in production (`/today` serves the app shell
  — verified live), though an explicit `_redirects` fallback is recommended
  for determinism.
- `.gitignore` correctly excludes env files, `dist`, and tooling state.
  Untracked `GEMINI.md` exists in the working tree — exclude or commit it
  before a clean deploy (`--commit-dirty=false` discipline).
- Local `dist/` is stale (from the Dec 13 build) and gitignored — a fresh
  `npm run build` is mandatory before deploying.

Blockers before entering **real** clinical data (not blockers for deploying
the current demo-scale system):

1. **Backups/PITR:** no backup or point-in-time recovery evidence found
   (free-tier Supabase). Establish scheduled logical backups (e.g. daily
   `pg_dump` to R2) and a tested restore before real patient data; confirm
   R2 bucket versioning/lifecycle for patient files.
2. **Single-operator recovery:** exactly one staff row (super_admin).
   Document owner account-recovery (Supabase dashboard access, credential
   custody) so the clinic is never locked out.
3. **Deploy hygiene:** fresh build from a clean tree, then verify on the
   production origin: deep links, palette search, New visit (independent),
   Resolve options, Record past visit encounter dating, and calendar
   booking. Keep `2a615fcb` as the rollback point until verified.

## Summary

Data-integrity controls are layered and DB-enforced (RLS + RPC-only clinical
writes + constraints + column grants + append-only amendments) with no
defects found. The system is safe to deploy from HEAD after a fresh build;
the remaining production-readiness work is operational (backups, recovery
documentation, CSP/CI hardening), not structural.
