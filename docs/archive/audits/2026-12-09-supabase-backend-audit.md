> **Superseded (2026-12-15):** point-in-time audit of the pre-Phase-12 backend (12 functions, sync-queue model). The current system has 5 Edge Functions and a `staff`-based authorization model — see `docs/SECURITY.md` and `docs/EDGE_FUNCTIONS.md`. Kept as history only. (Count corrected 2026-12-15: a fifth function, `sentry-tunnel`, is now live; the historical audit body below is unchanged.)

# Security, architecture, and reliability audit — Supabase backend

Date: 2026-12-09
Scope: `supabase/functions/**`, shared modules, `supabase/migrations/**`, RLS policies, database functions, deploy scripts.
Method: source review of every shared module and handler; read-only catalog queries against project `ivuxbezewdyteqzeizvx` (`pg_policies`, `pg_proc`, `pg_indexes`, `information_schema.role_table_grants`, `pg_extension`); Supabase advisors (security/performance); official documentation review; local `deno check` and `deno test`.

**No production deployment or migration was performed in this pass.** Production changes from earlier turns (CORS redeploy, `harden_functions_and_extension_schema`) are recorded separately. Items marked *Proposed* need explicit approval.

## Verdict

- **Confirmed vulnerabilities:** 2 open (both least-privilege, both have a proposed migration), 3 fixed (1 applied earlier, 2 fixed in code this pass).
- **Potential risks:** 3 (transactionality, secret rotation, storage delete scope).
- **Exemptions:** documented per Supabase advisors.
- **Authorization model:** Supabase Auth (gateway `verify_jwt` + `supabase.auth.getUser`) is used as intended; application-level clinic roles remain custom because no SDK can infer them.
- **Tests:** 26/26 pass; 5 new security regression tests.

## Architecture map

- 12 edge functions; three self-authenticating (`verify_jwt = false`): `google-calendar-callback` (OAuth), `google-calendar-worker` (worker secret), `submit-access-request` (public form).
- Shared modules: `clinic-edge.ts` (client, auth, CORS, errors, logging), `auth-handlers.ts` (access requests, staff, account setup), `handlers.ts` (Google Calendar endpoints + worker), `calendar-sync.ts` (queue processing), `google-calendar.ts` (Google API + token crypto).
- Authorization: Supabase Auth JWT → `requireClinicMember` → `public.users` role/status → handler role gate. RLS predicates (`is_active_clinic_member`, `is_clinic_admin`, `is_super_admin`) mirror this for direct PostgREST access.
- Google sync: DB triggers enqueue revisioned jobs; `claim_google_calendar_sync_jobs` uses `FOR UPDATE SKIP LOCKED`; `google-calendar-worker` processes with revision guards and retry/backoff.
- Deployment: `scripts/deploy-edge-functions.sh` → Supabase CLI (pin below), per-function `verify_jwt` flags.

## Findings

| ID | Severity | Status | Area | Finding | Fix |
| --- | --- | --- | --- | --- | --- |
| SEC-01 | High | **Applied** (2026-12-09), recorded | Database functions | `SECURITY DEFINER` functions defaulted to `EXECUTE` for `PUBLIC`, exposing trigger/queue functions over `/rest/v1/rpc` (e.g. queue insertion/DoS). | Revoked `EXECUTE` from `public, anon, authenticated`; re-granted only `current_clinic_access()`, `is_active_clinic_member()`, `is_clinic_admin()`, `is_super_admin()` to `authenticated, service_role`. Migration file added: `20261209110000_harden_functions_and_extension_schema.sql`. |
| SEC-02 | High | **Proposed** | RLS policies | Clinical tables (`patients`, `appointments`, `visits`, `treatments`, `patient_files`) use one `FOR ALL` policy gated by `is_active_clinic_member()`, so any staff JWT can `DELETE` clinical records directly through PostgREST, bypassing the UI's role gates. | Split into SELECT/INSERT/UPDATE (members) + DELETE (admins) in `20261209120000_least_privilege_grants_and_delete_policies.sql` (not applied). |
| SEC-03 | High | **Proposed** | Table privileges | `authenticated` holds `TRUNCATE`, `REFERENCES`, `TRIGGER` on clinical tables. `TRUNCATE` is **not subject to RLS**, so the grant nullifies row security if reachable. | Same proposed migration revokes these three privileges. |
| SEC-04 | High | **Fixed** | Deployed functions | Deployed v4 functions carried a stale duplicated CORS module with a hardcoded production origin, blocking localhost. | Single CORS implementation in `_shared/clinic-edge.ts`; all 12 functions redeployed (v5/v3) and verified with live preflight (`localhost`, production, unknown origins). |
| SEC-05 | Medium | **Fixed (code)** | Reliability | `provisionStaffUser` could orphan a user: `public.users` insert succeeded, `clinic_members` upsert failed, no rollback. | On membership failure, delete the `users` row and the invited auth user before throwing (`auth-handlers.ts`). |
| SEC-06 | Medium | **Proposed** | Default privileges | New functions in `public` inherit `EXECUTE` for `PUBLIC`, so future migrations can silently reintroduce SEC-01. | `alter default privileges in schema public revoke execute on functions from public, anon` in the proposed migration. |
| SEC-07 | Medium | **Fixed (code)** | CORS | Allow-list accepted any syntactically valid origin from env (`http://` non-local allowed); header list lagged SDK additions (trace headers). | `normalizeOrigin` requires `https:` or loopback `http:`; header list now matches the official SDK list + `x-worker-secret`. |
| SEC-08 | Medium | **Fixed (code)** | Observability | No structured logging; failures carried no redaction policy. | `logEvent()` emits JSON with automatic redaction (`token`, `secret`, `email`, `phone`, `authorization`, `apikey`); used for worker completion/failure and 500s. |
| SEC-09 | Medium | **Fixed (code)** | Reproducibility | Deploy script used floating `npx supabase` and a deprecated flag; JSR imports floated on major version. | CLI pinned to `3.5.0` (`SUPABASE_CLI_VERSION` override), `--remote` flag; `supabase/functions/deno.json` pins `supabase-js@2.120.0`, `std/encoding@1.0.11`, `std/assert@1.0.19`; `deno task test`. |
| SEC-10 | Medium | **Accepted — product decision** | Storage RLS | `storage.objects` patient-files `DELETE` allows any active member. | Left unchanged: deleting clinical photos is a staff workflow. If it should be admin-only, mirror the SEC-02 split. |
| SEC-11 | Medium | **Potential** | Reliability | `manage-staff` and approval flows mutate auth (ban), `users`, and `clinic_members` across separate REST calls; a mid-way failure leaves partial state. | Documented; a transactional DB RPC is the native fix if it becomes a real problem. Avoid speculative refactor. |
| SEC-12 | Medium | **Potential** | Secrets | No documented rotation for `GOOGLE_TOKEN_ENCRYPTION_KEY` (AES-GCM, no key id) or `GOOGLE_SYNC_WORKER_SECRET`. | Runbook note below; rotation of the encryption key requires re-encrypting stored refresh tokens. |
| SEC-13 | Low | **Accepted** | Abuse control | Rate limiting exists only for `submit-access-request` (20/5 min global, per-email 15 min); other endpoints rely on JWT auth + platform limits. | Documented; add per-user limits only if abuse is observed. |
| SEC-14 | Low | **Accepted** | Validation | Runtime validation is hand-written (length, UUID, email, enum checks) rather than a schema library. | Consistent and tested; adopt `zod` only with a wider handler refactor, not selectively. |
| SEC-15 | Info | **Accepted** | Tenant model | Clinical tables have no `clinic_id`; isolation is membership-based single-tenant by design. | Documented; multi-clinic would require a schema redesign, not a policy tweak. |
| SEC-16 | Info | **Exempt** | Advisors | `rls_enabled_no_policy` on `google_calendar_*`; `anon` grants on `storage.*`; unused indexes. | `google_calendar_*` are server-only with no grants (RLS + zero policies = deny-all). Storage grants are platform defaults constrained by storage RLS. Index stats are hours old. |
| SEC-17 | Low | **Accepted** | Bootstrap | `current_clinic_access()` auto-provisions `super_admin` for the verified clinic Google address. | Safe: requires `auth.users.email_confirmed_at` for that exact address; re-verified each call. |

## Verified strengths

- OAuth: 64-hex-char state, SHA-256 hash stored, single-use delete, 10-minute expiry, user-bound, admin re-check at callback; refresh token AES-GCM encrypted with random IV.
- Worker: constant-time secret compare, `verify_jwt = false` with its own auth, `FOR UPDATE SKIP LOCKED` claim, 3-minute lease, revision guard prevents stale writes, capped exponential backoff.
- Functions: all `SECURITY DEFINER` DB functions pin `search_path = ''`; service-role-only RPCs assert `request.jwt.claim.role = 'service_role'`.
- Errors: user-facing 4xx messages are deliberate; 5xx responses are generic with structured redacted logging.
- CORS: one implementation, `Vary: Origin`, unknown origins never echoed (verified live).

## Official documentation alignment

- Supabase Edge Function auth: `verify_jwt = true` is the default and the gateway validates the JWT before the handler; `supabase.auth.getUser` / `ctx.userClaims` are the supported user lookups (https://supabase.com/docs/guides/functions/auth).
- CORS: since `@supabase/supabase-js` 2.95 the SDK exposes the authoritative `corsHeaders` list including trace-context headers; manual dynamic-origin handling is still required for multi-origin allow-lists (https://supabase.com/docs/guides/functions/cors).
- Evaluated `@supabase/server` (`withSupabase`): it would replace our preflight + JWT verification with a wrapper. Deferred deliberately: it is a breaking entrypoint restructure across 12 functions, while our auth already uses Supabase Auth and the custom layer is authorization (clinic roles), which the wrapper does not supply. Revisit as a dedicated refactor.

## Changes in this pass (local, validated)

- `_shared/clinic-edge.ts`: origin protocol validation; official allow-header list; `logEvent` with redaction; generic 500 logging.
- `_shared/auth-handlers.ts`: provisioning rollback.
- `_shared/handlers.ts`: structured worker logging.
- `supabase/functions/deno.json`: pinned imports + `deno task test`.
- `scripts/deploy-edge-functions.sh`: pinned CLI, `--remote`.
- `supabase/migrations/20261209110000_...`: records the applied hardening.
- `supabase/migrations/20261209120000_...`: **proposal only** (least privilege + default privileges).
- `_shared/security_test.ts`: 5 regression tests (CORS allow/deny, configured fallback, hash determinism, AES-GCM tamper rejection, log redaction).

Validation: `deno check _shared/*.ts` clean; `deno task test` → **26 passed, 0 failed**; frontend `tsc` and `vite build` unaffected.

## Approval required before these take effect

1. **Apply** `20261209120000_least_privilege_grants_and_delete_policies.sql` (changes staff DELETE behavior; also revokes TRUNCATE and sets default privileges). Behavior change is intentional but must be approved.
2. **Redeploy** all functions to ship the local changes (origin validation, logging, rollback). Deployed versions currently predate this pass.
3. Decide whether patient-file deletion in storage stays member-wide (SEC-10).

## Manual configuration and limitations

- Enable **Leaked Password Protection** in Authentication → Policies (dashboard-only).
- Optional: set `DENTALLIFE_ALLOWED_ORIGINS` for additional non-localhost origins.
- Secret rotation runbook: rotate `GOOGLE_SYNC_WORKER_SECRET` by updating Function secrets and Vault (`dentallife_google_worker_secret`); rotate `GOOGLE_TOKEN_ENCRYPTION_KEY` only with re-encryption of `google_calendar_connections` (no key-id field exists).
- Transactionality of multi-table admin mutations remains per-call (SEC-11); transactional RPC is the documented native remedy.
- Single-tenant isolation is a product constraint (SEC-15).

## Phase 9.4 observability and operational security

- **Telemetry separation & redaction**: `internal.worker_telemetry` is isolated in `internal` with RLS enabled and zero grants to `public`/`anon`/`authenticated`. `public.record_worker_telemetry` (service-role only) sanitizes `metrics` via `internal.sanitize_telemetry_metrics()` before persistence, keeping disposable operational telemetry separate from clinical `internal.audit_logs`.
- **Bounded retention**: `internal.prune_worker_telemetry(48)` is scheduled hourly (`dentallife-prune-worker-telemetry`) to bound operational telemetry and cron run history to a 48-hour window.
- **Read-only diagnostics**: `public.get_operational_diagnostics()` derives the actor from the JWT and requires an active `admin`/`super_admin` in `clinic_members` (with `auth.users` ban/deletion checks), returning only aggregate operational state, Vault readiness booleans/key names, and sanitized alerts. The `get_operational_diagnostics(p_actor_id)` overload is a `service_role`-only compatibility wrapper for the hosted Phase 9.4 diagnostics entrypoint, retired at production cutover.
- **Anonymous access requests (Phase 10.2)**: `public.submit_clinic_access_request` is `anon`-executable and self-limiting — raw-size guards before normalization, an advisory-lock-serialized global 20-per-5-minutes cap (atomic under concurrency; proven by `scripts/test-access-request-rate-limit.sh`), uniform duplicate/membership responses, and index-backed probes (`access_requests_requested_recent_idx`, `access_requests_email_recent_idx`). Residual accepted risk: the quota is global rather than per-caller (PostgreSQL receives no trustworthy client IP), so a distinct-email flood can delay legitimate sign-ups; per-caller/IP limiting is a Phase 11 item.

No public API contracts changed in this pass. The only behavioral change proposed is SEC-02/SEC-03.

## Phase 10 Google Calendar status

The authenticated `public.get_google_calendar_status()` RPC is a read-only `SECURITY DEFINER` entry point because it projects from a table in the non-exposed `internal` schema. The function pins `search_path`, resolves the actor from `auth.uid()`, and checks current clinic role, membership status, deletion and ban state. Its response excludes encrypted credentials, token IV, and worker backoff data. pgTAP covers role grants, authorization, and the status projection.

The directory search also uses a bounded `SECURITY DEFINER` RPC. PostgreSQL retained a sequential scan for the substring `ILIKE` predicates under table RLS even after a trigram index was added. The authenticated RPC checks the current clinic membership and Auth record before executing static SQL against the fixed directory projection. Regression coverage verifies anon and nonmember denial, banned-token rejection, archival filtering, and literal match behavior. The dashboard snapshot uses `SECURITY INVOKER` and existing RLS.

Scheduler configuration failures and worker warnings are operational events. The shared dispatcher records missing-key names in `internal.worker_telemetry`. The hourly prune touches that relation and the four DentalLife jobs' run history. Existing audit history stays under clinical and security retention rules.
