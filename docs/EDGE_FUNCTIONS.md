# Edge functions, CORS, and backend hardening

## Dependencies and auth

- Supabase client: `@supabase/supabase-js` pinned in `supabase/functions/deno.json` to JSR `2.120.0` (service client for server work, anon client only to call `auth.getUser(token)`).
- Base64: `@std/encoding@1.0.11/base64` — no hand-rolled encoders.
- Tests: `deno task test` from `supabase/functions/` (45 tests, includes CORS/redaction/crypto regressions, Google Calendar sync, and patient file worker logic).
- Authentication is Supabase's: the gateway verifies JWTs on user-facing functions (`verify_jwt: true`), then the handler calls `supabase.auth.getUser(token)` for the user record. There is no custom JWT parsing or session handling in the edge layer.
- CORS: one shared implementation in `supabase/functions/_shared/clinic-edge.ts`. The allow-header list mirrors the official SDK list (including trace headers) plus `x-worker-secret`; origins are dynamic and restricted to HTTPS or loopback. Never add a second copy.
- `@supabase/server` (`withSupabase`) was evaluated and deferred; see `docs/SECURITY_AUDIT.md` for the rationale.

## Deploying functions

Deployed functions are usually stale relative to this repo. Redeploy all of them from source with:

```bash
supabase login          # session must own project ivuxbezewdyteqzeizvx
supabase link --project-ref ivuxbezewdyteqzeizvx
./scripts/deploy-edge-functions.sh
```

The script keeps `verify_jwt` on for user-facing functions and off for the self-authenticating ones (`google-calendar-callback`, `google-calendar-worker`, `submit-access-request`, `patient-file-cleanup`, `patient-file-reconciliation`). The `patient-file-retry-deletion` function uses standard JWT verification (admin-only). It pins the CLI (`SUPABASE_CLI_VERSION`, default `3.5.0`) and targets with `--remote`, so deploys are reproducible.

## Google Calendar status

Settings reads connection status through the authenticated `get_google_calendar_status()` Data API RPC. For rollout, apply the forward migration before publishing the frontend. Keep the legacy `google-calendar-status` deployment available while older clients remain in use. Retire it separately once the frontend cutover is verified and production deletion is approved.

## Patient file workers

Three edge functions manage patient file lifecycle:

- `patient-file-cleanup`: Processes deletion jobs (removes Storage objects). Authenticates via `x-worker-secret` header. Scheduled hourly via pg_cron.
- `patient-file-reconciliation`: Scans for orphaned objects and expired reservations. Authenticates via `x-worker-secret` header. Scheduled daily at 3 AM via pg_cron. Default grace period: 3 days (4320 minutes), hard minimum: 60 minutes.
- `patient-file-retry-deletion`: Admin-only endpoint to retry failed deletion jobs. Requires clinic admin authentication via JWT.

All worker functions use the `PATIENT_FILE_WORKER_SECRET` environment variable (or vault secret `dentallife_patient_file_worker_secret` in production). The retry endpoint is user-facing and requires admin privileges.

Cron jobs invoke workers via `internal.invoke_google_calendar_worker()`, `internal.invoke_patient_file_cleanup_worker()`, and `internal.invoke_patient_file_reconciliation_worker()`. These functions read credentials from Supabase Vault, propagate an `x-request-id` correlation header, and record `scheduler_dispatched` or `scheduler_skipped_missing_vault_config` events in `internal.worker_telemetry` (naming only missing Vault keys, never secret values).

## Observability and diagnostics (Phase 9.4)

- **Structured logging**: Edge Functions emit JSON logs via `logEvent()` with `request_id`, `duration_ms`, `outcome`, and sanitized `error_class` (`sanitizeErrorClass`). Sensitive keys (`authorization`, `apikey`, `token`, `secret`, `password`, `email`, `phone`, `cookie`, `credential`, `diagnosis`, `complaint`, `clinical`) are redacted to `[redacted]`.
- **Operational telemetry**: `internal.worker_telemetry` stores disposable worker/scheduler telemetry separately from clinical `internal.audit_logs`, with 30-day / 50,000-row bounded retention (`internal.prune_worker_telemetry`).
- **Admin diagnostics**: `operational-diagnostics` (`GET /functions/v1/operational-diagnostics`, JWT + active clinic admin) calls `public.get_operational_diagnostics(p_actor_id)` to return Vault readiness, `pg_cron` scheduler status, `pg_net` 24h HTTP delivery counts, queue depths/oldest pending jobs/expired leases, terminal failures, reconciliation cursor state, recent telemetry, and active threshold alerts without exposing secrets or clinical/patient PII.

The CLI is linked to `ivuxbezewdyteqzeizvx` and deploys succeed from this workspace. If a different machine fails with 403, re-run `supabase login` with an account that owns the project.

## CORS contract

All functions share one CORS implementation in `supabase/functions/_shared/clinic-edge.ts`:

- `Access-Control-Allow-Origin` echoes the request `Origin` when it is one of:
  - the `DENTALLIFE_APP_URL` origin,
  - any origin listed in `DENTALLIFE_ALLOWED_ORIGINS` (comma-separated), or
  - any `http://localhost:*` / `http://127.0.0.1:*` origin (local development),
  
  otherwise it falls back to the configured app origin.
- `Vary: Origin` is always sent.
- Never add a second CORS implementation. Earlier deployed versions carried a duplicated copy in `_shared/google-calendar.ts` with a hardcoded production origin; that drift caused the localhost CORS failures on Settings and Team.

Verify after deploy:

```bash
curl -si -X OPTIONS https://ivuxbezewdyteqzeizvx.supabase.co/functions/v1/google-calendar-connect \
  -H "Origin: http://localhost:5173" -H "Access-Control-Request-Method: POST" | grep -i access-control
# expect: access-control-allow-origin: http://localhost:5173
```

## Database hardening (applied 2026-12-09)

Migration `harden_functions_and_extension_schema`:

- Moved `btree_gist` from `public` to `extensions` (search_path already resolves it).
- Revoked `EXECUTE` from `PUBLIC`, `anon`, and `authenticated` on every `SECURITY DEFINER` function in `public`, then re-granted only:
  - `current_clinic_access()` — the one RPC the app calls,
  - `is_active_clinic_member()`, `is_clinic_admin()`, `is_super_admin()` — required by RLS predicates.
- Trigger functions (`enforce_*`, `prevent_*`, queue helpers) and `invoke_google_calendar_worker()` now have no API grants; triggers and cron still run them.

Remaining advisors and why they are untouched:

- `rls_enabled_no_policy` on the three `google_calendar_*` tables: intentional. These tables are server-only; `anon`/`authenticated` have no table grants, so RLS plus zero policies is defense-in-depth, not a gap.
- `authenticated_security_definer_function_executable` for the four functions above: intentional API surface, restricted from `anon`.
- `unused_index` advisories: statistics are young (the project was seeded today). No indexes were dropped or added; revisit after real traffic.

## Auth posture

- No custom access-token hook. The app resolves role and clinic membership through `current_clinic_access()` at startup; duplicating that into JWT claims would go stale after role changes and add a second source of truth.
- No `before-user-created` hook. Super-admin email invariants are enforced by table triggers; staff provisioning goes through service-role edge functions.
- Manual dashboard step: enable **Leaked Password Protection** (Authentication → Policies) — it is not settable through SQL or the MCP tools.
- Optional: add `DENTALLIFE_ALLOWED_ORIGINS` to function secrets when more than one non-localhost origin must be allowed.
