# Phase 12.2 Report — Integration finalization (deploy + Tremor palette + fixed-Google readiness)

## Deployed-frontend compatibility (12.2.4) — found broken, now deployed & verified

- The previously deployed Pages build was pre-Phase-12: sign-in authenticated
  (200) but authorization called the removed `current_clinic_access` RPC
  (404) → fail-closed blocked screen. Verified live before deploying.
- Frontend built and deployed to Cloudflare Pages **production**
  (project `dentallife-hospital-management-system`, deployment `7ce9fde8`,
  branch `feat/post-phase-11-work` — the project's production branch; an
  initial `--branch main` deploy landed as preview and was superseded).
- Verified on the production origin: new copy ("appointment invitations"),
  authenticated Overview renders against the simplified backend
  (`current_staff_access` 200). Note: existing tabs may serve the stale
  shell until the service worker updates (second navigation picks up the
  new precache) — expected PWA behavior, not a deploy defect.
- R2 CORS now includes the production origin
  (`https://dentallife-hospital-management-system.pages.dev`, GET/PUT,
  Content-Type/Content-Length/If-None-Match) alongside dev origins.

## Fixed Google connection (12.2.1) — code ready, awaiting console fix + consent

Implemented now (deployed):

- `GOOGLE_REFRESH_TOKEN` backend secret, when present, is used for all
  Calendar calls in preference to the DB-stored credential; no hardcoded
  tokens or fallback emails remain (`GOOGLE_CALENDAR_ACCOUNT_EMAIL` is now
  a required secret and has been set).
- New `status` action on the `google-calendar` function; Settings reads
  status from it (the `get_google_calendar_status` RPC is no longer used
  by the frontend).

Blocked on one operator action: the OAuth consent request fails with
`redirect_uri_mismatch` — the exact redirect URI
`https://ivuxbezewdyteqzeizvx.supabase.co/functions/v1/google-calendar-callback`
is not registered (or not exactly registered) on the OAuth Web client in
Google Cloud Console. **Operator: register that exact URI on the Web
client, then tell the agent** — the agent will re-open consent and ask at
the consent screen (sign in with the clinic account, not a personal one).

Remaining cutover once consent completes (single follow-up batch):

1. Export the stored encrypted refresh token to the `GOOGLE_REFRESH_TOKEN`
   secret via a temporary admin-only export function (value never printed;
   function deleted immediately after).
2. Forward migration: drop `internal.google_calendar_connections` +
   `internal.google_calendar_oauth_states`, simplify
   `begin_google_invitation` (no connection consult/token fields), drop
   OAuth-state/connection/status RPCs. Tables 11 → 9.
3. Remove `connect`/`disconnect` actions + `google-calendar-callback`
   function (repo + live): Edge Functions 4 → 3.
4. Settings UI becomes status-only (Connected), no connect/disconnect.
5. Verify a real invitation send against the fixed connection.

## Tremor palette (design tokens)

Bespoke DentalLife hues are replaced by Tremor palette values behind the
unchanged semantic token names (`primary`, `surface*`, `text*`, status
ramps — blue-600/gray/emerald/amber/red/violet/pink). Patient-form
high-contrast tokens retained as an accessibility exception. Elevation and
motion tokens unchanged. See DESIGN.md "Phase 12.2 revision".

## Other

- `AGENTS.md` rewritten per operator instruction: single primary database,
  no production-approval gates, direct Pages deploys, secrets backend-only.
- Leaked-password protection items **removed** from the roadmap: requires a
  paid tier; this project is on the free tier.
- Verified: `typecheck` + `arch:check` pass; production origin signed-in
  inspection via Ardia (overview render, clean console).

## Fixed-connection cutover — completed (same day, follow-up commit)

Operator registered the exact redirect URI in Google Cloud Console and
completed consent with the clinic account in Ardia. Then:

1. Exported the stored refresh token to the `GOOGLE_REFRESH_TOKEN` secret
   via a temporary admin-only Edge Function (value never printed; function
   deleted immediately after). Required a one-line guard fix first
   (`20261213190432_google_disconnect_guard_fix`: the disconnect RPC's
   unconditional DELETE is rejected by a hosted safety guard).
2. Migration `20261213190522_fixed_google_connection`: dropped
   `internal.google_calendar_connections` + `internal.google_calendar_oauth_states`
   and their RPCs; `begin_google_invitation` no longer consults any
   connection row or returns credential material; the invalidation trigger
   no longer reads connection status. **Tables: 11 → 9.**
3. Edge `google-calendar` reduced to `status` + `invite` actions on the
   fixed secret token; `google-calendar-callback` deleted (repo + live).
   **Edge Functions: 4 → 3**, all JWT-verified.
4. Settings is status-only (Connected), no connect/disconnect anywhere.
5. Frontend redeployed to Pages production; verified on the production
   origin: Settings shows Connected, and a real invitation send against
   the fixed connection succeeded (event created, `invitation_status=sent`,
   `invitation_account` = clinic account). Database types regenerated.

Current counts: **9 tables, 3 Edge Functions, 0 cron jobs, 0 telemetry.**

## Commits

- `288b73c` — fixed-Google-ready edge, Tremor palette, Pages production deploy
- `cc9f22b` — fixed Google connection cutover (this section)

Frontend is deployed from `feat/post-phase-11-work`; not merged.
