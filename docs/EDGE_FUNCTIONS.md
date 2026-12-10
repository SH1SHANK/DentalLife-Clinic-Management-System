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

The script keeps `verify_jwt` on for user-facing functions and off for the self-authenticating ones (`google-calendar-callback`, `google-calendar-worker`, `submit-access-request`, `patient-file-cleanup`, `patient-file-reconciliation`). It pins the CLI (`SUPABASE_CLI_VERSION`, default `3.5.0`) and targets with `--remote`, so deploys are reproducible.

## Direct database operations

Connection status and appointment retry use `get_google_calendar_status()` and `retry_google_calendar_sync()`. Team uses `get_team_directory()` and `reject_clinic_access_request()`. Account setup calls `complete_my_account_setup()`. Operators use `retry_failed_patient_file_deletion()` and `get_operational_diagnostics()`.

Apply forward migrations before publishing the frontend. Keep the seven legacy Edge deployments available while older clients or operators still use them. Retire their hosted routes after validating the frontend and operator cutover and obtaining production deletion approval. The deploy script updates the remaining functions without pruning hosted routes.

## Patient file workers

Two Edge Functions manage patient file Storage work:

- `patient-file-cleanup`: Processes deletion jobs (removes Storage objects). Authenticates via `x-worker-secret` header. Scheduled hourly via pg_cron.
- `patient-file-reconciliation`: Scans for orphaned objects and expired reservations. Authenticates via `x-worker-secret` header. Scheduled daily at 3 AM via pg_cron. Default grace period: 3 days (4320 minutes), hard minimum: 60 minutes.

Both worker functions use the `PATIENT_FILE_WORKER_SECRET` environment variable. The scheduler reads the matching `dentallife_patient_file_worker_secret` Vault entry. Administrators retry failed jobs through the authenticated database RPC with `p_job_id`.

Calendar and cleanup cron jobs check queue eligibility before dispatch. Calendar also checks connection and backoff state. The worker claim transaction remains authoritative for active leases, concurrent claims, and retry timing. Reconciliation keeps its daily dry-run schedule to find objects outside the deletion queue.

The three scheduler functions use `internal.dispatch_worker()` to read credentials from Vault and propagate `x-request-id`. Successful delivery and its correlation header are available in `net._http_response` for the platform's response TTL. Missing configuration produces a bounded operational warning with the affected key names.

## Observability and diagnostics (Phase 9.4)

- **Structured logging**: Edge Functions emit JSON logs via `logEvent()` with `request_id`, `duration_ms`, `outcome`, and sanitized `error_class` (`sanitizeErrorClass`). Sensitive keys (`authorization`, `apikey`, `token`, `secret`, `password`, `email`, `phone`, `cookie`, `credential`, `diagnosis`, `complaint`, `clinical`) are redacted to `[redacted]`.
- **Operational telemetry**: `internal.worker_telemetry` stores warnings and errors. Each hourly prune removes telemetry and the four application cron jobs' run history older than 48 hours. During normal scheduling the deletion lag is under one hour. After an outage, confirm the prune succeeds before reporting the 72-hour operational ceiling as met. Clinical audit records and revisions have their own retention rules.
- **Admin diagnostics**: `POST /rest/v1/rpc/get_operational_diagnostics` accepts `{}` with an active clinic administrator's JWT. It returns Vault readiness, scheduler and delivery status, queue depth, oldest pending jobs, expired leases, terminal failures, reconciliation state, recent operational warnings, and active alerts. The response excludes secret values and clinical records.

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
