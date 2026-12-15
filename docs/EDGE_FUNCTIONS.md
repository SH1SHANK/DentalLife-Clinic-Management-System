# Edge Functions

Six live functions share one envelope (`_shared/clinic-edge.ts`): allowlist
CORS, request IDs, auth-before-parse, redacted structured logs, and generic
500s. Authenticated handlers verify the caller JWT, confirmed email, and
active `staff` row under caller RLS **before** parsing bodies or using the
service role. `clinic-invitations` instead forwards the caller's JWT to RPCs
so SQL role checks apply. `posthog-tunnel` is the exception: it is
JWT-exempt (browser payloads carry the public PostHog project token,
not a user JWT) and validates that token against
`POSTHOG_PROJECT_TOKEN` plus the shared CORS allowlist before
forwarding. `support-notify` is likewise JWT-exempt but validates a
shared webhook secret header instead (database-triggered delivery).

| Endpoint | JWT | Purpose |
| --- | --- | --- |
| `clinic-invitations` | required (admin) | Invitation create / regenerate / revoke |
| `google-calendar` | required (member) | Connection status; appointment invitation dispatch |
| `patient-files-r2` | required (member) | Presigned upload/preview/download, promote, archive/delete; avatar actions |
| `submit-access-request` | **none** (`verify_jwt: false`) | Public password-free access requests via service-role RPC |
| `posthog-tunnel` | **none** (`verify_jwt: false`) | Forwards browser PostHog payloads to ingestion incl. logs (`POST /i/v1/logs`); token-validated (body or `?token=`), path-allowlisted, ≤1 MiB |
| `support-notify` | **none** (`verify_jwt: false`) | pg_net webhook target for support requests: header-secret validated, emails the developer via Resend, emits structured outcome events; fail-closed, never blocks persistence |

`manage-staff` is **retired and undeployed**: the legacy provisioning
actions returned `410` during the transition window and the function was
deleted entirely once invitation-first onboarding was verified in
production. Rollback to pre-retirement behaviour redeploys from the
historical commit per [RELEASE_PROCEDURE.md](RELEASE_PROCEDURE.md) — no
live stub is kept.

## clinic-invitations

Admin-gated (`requireClinicAdmin`); every operation calls RPCs with the
caller's JWT, so role authority is enforced in SQL:

- `create` — email (bound), recipient name, optional designation/message,
  role (`staff` needs admin+; `admin` needs super-admin), optional
  `access_request_id`, expiry 1–168h. Returns the one-time plaintext link.
- `regenerate` — rotates the token on the same invitation row, preserves
  the original validity window, revokes any other outstanding invitation
  for the email, and refuses emails that already belong to a member.
- `revoke` — revokes an outstanding invitation.

There is **no server-side email delivery**. Administrators share links
manually from the app (copy, WhatsApp, their own email client, native
share). `DENTALLIFE_APP_URL` must be the exact frontend origin or links
cannot be built.

Errors: `42501` → 403; `PT400/PT409` → 409 with the RPC message; `PT404` →
404; unique-violation `23505` (create/regenerate race backstop) → 409.

## google-calendar

Any active member may call it. Authorization runs **before** body parsing.

- `{action:"status"}` → fixed-connection status (no credentials exposed).
- `{action:"invite", appointmentId, updatedAt}` → dispatches a one-way
  invitation through the clinic's fixed Google credential
  (`GOOGLE_REFRESH_TOKEN` + `GOOGLE_CALENDAR_ACCOUNT_EMAIL` secrets).
  The `begin_google_invitation` RPC guards conditional state updates;
  payloads carry timing + attendee email only — never clinical notes.
  An API success is not proof of email delivery.

See [GOOGLE_CALENDAR.md](GOOGLE_CALENDAR.md) for token rotation.

## patient-files-r2

Member-gated; every action checks file ownership/patient access under
caller RLS before the service role is used:

- Reserve a staging upload → server returns a presigned PUT (300s) to
  `staging/…`; the browser uploads bytes directly to R2.
- Complete/promote: the server HEADs the object, verifies size and
  magic bytes, then promotes it to an opaque permanent key.
- Preview/download: newly authorized presigned GETs (60s). Never persist
  these URLs (not in service-worker or local storage).
- Archive/delete with lifecycle markers; permanent deletion is
  admin-only and keeps the pending marker until R2 deletion confirms.
- Avatar actions (profile photos) ride the same envelope.

A deactivated member cannot mint new URLs; already-issued URLs remain
valid until expiry (≤60s for reads) — the documented residual window.

## submit-access-request

One of three JWT-exempt endpoints (see table above). Validates a strict password-free payload
(full name, email, optional phone/designation/message), then calls the
service-role-only `submit_access_request` RPC, which enforces a global
quota under an advisory lock and answers non-enumeratingly (existing
members and duplicate pending emails receive the same confirmation).
Approval issues an invitation; credentials are created only during
onboarding. See [the retention decision](decisions/access-request-retention.md).

## support-notify

Database-webhook receiver for `support_requests` (pg_net trigger on
insert/status change). JWT-exempt with shared-header auth
(`x-webhook-secret` vs `SUPPORT_WEBHOOK_SECRET`, timing-safe,
fail-closed 401). INSERT emails the developer via Resend when
`RESEND_API_KEY` + `SUPPORT_NOTIFY_EMAIL` are configured; UPDATE
captures a structured `support_status_changed` event (category +
to-status enums only). Message text goes only to the developer
email — never to PostHog or GitHub. Notification failure never
blocks or loses the persisted request. See
[POSTHOG.md](POSTHOG.md) Phase 6.

## posthog-tunnel

Browser PostHog payloads are POSTed here instead of directly to
`us.i.posthog.com` (client blockers drop direct ingestion posts —
verified `ERR_BLOCKED_BY_CLIENT` in the development browser — and
this avoids an extra CSP allowance and locked-down-network
failures). The handler enforces the shared CORS origin allowlist,
caps bodies at 1 MiB, validates the payload's project token
against the `POSTHOG_PROJECT_TOKEN` secret, allows only SDK
ingestion/config paths (`/i/v0/e/`, `/batch/`, `/e/`, `/decide/`,
`/flags/`, `/array/...`, `/i/v1/logs`, `/static/...`,
`/api/surveys`), forwards accepted POST bodies byte-identical,
boundary-checks GET prefixes and rejects dot-segment paths,
forwards only an allowlisted header set, and logs nothing. It is deployed with `--no-verify-jwt`; the browser URL
carries the public anon/publishable key as `apikey`, which satisfies
the gateway and is safe in client code. See the observability
section of [SECURITY.md](SECURITY.md#observability-existing-infrastructure-only)
and [POSTHOG.md](POSTHOG.md).

## Shared helpers (`_shared/`)

- `clinic-edge.ts` — CORS (configured origins + loopback only when the
  deployment origin itself is loopback), `requireClinicMember/Admin`,
  `userClient`/`serviceClient`, `json` envelope (private, no-store),
  redacted logging, error sanitization. Covered by `security_test.ts`.
- `r2.ts` — presigned PUT/GET creation, promotion (HEAD + ETag + magic
  bytes), deletion.
- `google-calendar.ts` — fixed-connection status and invitation dispatch.
- `posthog.ts` — Edge exception capture adapter (REST ingestion,
  sanitized `$exception` payloads with full SDK metadata, scheduled
  via `waitUntil`).
- `posthog-tunnel.ts` — pure forwarding decisions for
  `posthog-tunnel` (token/path/size validation; unit-tested).

## Configuration and deployment

Edge secrets (Supabase project secrets, never frontend env):
`DENTALLIFE_APP_URL`, `DENTALLIFE_ALLOWED_ORIGINS` (optional),
`R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`,
`R2_SECRET_ACCESS_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ACCOUNT_EMAIL (+
GOOGLE_TOKEN_ENCRYPTION_KEY legacy)`, `POSTHOG_PROJECT_TOKEN`,
`POSTHOG_HOST` (optional), `POSTHOG_RELEASE` (set automatically by
the deploy script to the short git SHA), `SUPPORT_WEBHOOK_SECRET`,
`RESEND_API_KEY`, `SUPPORT_NOTIFY_EMAIL` (+ optional
`SUPPORT_FROM_EMAIL`; support mail stays inactive until these are
set), plus platform-managed `SUPABASE_*`. Locally, variables belong
in `supabase/functions/.env` (gitignored; see
`supabase/functions/.env.example`).

`scripts/deploy-edge-functions.sh` deploys the six live endpoints and
requires an explicit `SUPABASE_PROJECT_REF` — it never defaults to the
linked project. Redeploy only functions whose source or shared helpers
changed; verify versions with `supabase functions list`.

Supabase Auth's own emails (verification, recovery) are dashboard
configured and unaffected by anything above.
