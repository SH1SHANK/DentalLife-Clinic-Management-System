# Environment variables

One table, every variable. **Secret** means the value must never appear in
frontend bundles, git, logs, or chat. Public values are safe to expose but
still environment-specific.

## Frontend (Vite, build-time injected)

| Variable | Required | Public? | Consumer | Notes |
| --- | --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | yes | public | `src/shared/config/env.ts` | Project API URL. Local dev points at the stack (`http://127.0.0.1:<api-port>`). |
| `VITE_SUPABASE_ANON_KEY` | yes | public (publishable key) | Supabase client | The anon/publishable key only — never the service-role key. |
| `VITE_APP_BUILD_ID` | no | public | Diagnostics reports | Stamped at build time from git by `vite.config.ts`; do not set by hand. |
| `VITE_POSTHOG_KEY` | no | public (project token) | `src/shared/config/env.ts` → `src/infrastructure/posthog/` | PostHog browser project token; unset = reporting disabled (local dev/tests). Payloads are forwarded via the `posthog-tunnel` Edge Function. |
| `VITE_POSTHOG_HOST` | no | public | PostHog api host override | Optional ingestion host override; defaults to the `posthog-tunnel` Edge Function on the Supabase origin. |

> The service-role key must **never** be a `VITE_*` variable. It exists
> only in Supabase Edge secrets (platform-managed `SUPABASE_SERVICE_ROLE_KEY`).

## Edge Functions (`supabase/functions/.env` locally; project secrets in prod)

| Variable | Required | Secret? | Consumer |
| --- | --- | --- | --- |
| `DENTALLIFE_APP_URL` | yes | no (origin) | Invitation link building + CORS allowlist (exact frontend origin) |
| `DENTALLIFE_ALLOWED_ORIGINS` | no | no | Extra comma-separated CORS origins |
| `R2_ACCOUNT_ID` | yes | no | R2 S3 client |
| `R2_BUCKET_NAME` | yes | no | Target bucket (`dentallife-patient-files-dev` in prod) |
| `R2_ACCESS_KEY_ID` | yes | **secret** | R2 S3 credentials (bucket-scoped in prod) |
| `R2_SECRET_ACCESS_KEY` | yes | **secret** | R2 S3 credentials |
| `GOOGLE_CLIENT_ID` | yes (calendar) | no | Fixed clinic Google connection |
| `GOOGLE_CLIENT_SECRET` | yes (calendar) | **secret** | Token mint/refresh |
| `GOOGLE_REFRESH_TOKEN` | yes (calendar) | **secret** | Fixed connection refresh token |
| `GOOGLE_CALENDAR_ACCOUNT_EMAIL` | yes (calendar) | no | Organizer identity for invitations |
| `POSTHOG_PROJECT_TOKEN` | yes (tunnel + Edge capture) | **secret** | `posthog-tunnel`; Edge capture adapter | Project token the tunnel validates payloads against; unset = tunnel rejects and Edge capture is disabled. |
| `POSTHOG_HOST`, `POSTHOG_RELEASE` | no | no | Edge capture adapter tuning | Optional ingestion host (default `https://us.i.posthog.com`) and release tag for Edge events (defaults unset). |

| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `SUPABASE_JWKS`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS` | platform | mixed | Injected by Supabase into every function; never set by hand in prod |

## Tooling / CI

| Variable | Where | Purpose |
| --- | --- | --- |
| `SUPABASE_PROJECT_REF` | `scripts/deploy-edge-functions.sh` | Explicit deploy target (script refuses to default) |
| `SUPABASE_CLI_VERSION` | deploy script | Pins CLI used via `npx supabase@<version>` (default `3.6.0`) |
| `SUPABASE_STACK` | local test stacks | Selects a named local stack for pgTAP/type checks |
| `SUPABASE_ACCESS_TOKEN` | CLI auth (optional) | Non-interactive CLI auth in CI-like shells |

## Templates

- `.env.example` (repo root) — frontend variables with safe placeholders.
- `supabase/functions/.env.example` — Edge variables for local function runs.

Production values live only in Supabase project secrets and the Pages
build environment used at deploy time. Rotate by replacing the secret
and redeploying the affected function — see
[incident response](../operations/incident-response.md) for the Google-token rotation path.
