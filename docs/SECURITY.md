# DentalLife Security Model

## Authentication and authorization

- Supabase Auth verifies identity. `staff.id` is the Auth UUID. No email address or editable token claim confers a role. Public signups are **enabled** so invited users can create their Auth identity during onboarding — but an Auth account alone grants nothing: membership is provisioned only by `accept_clinic_invitation` after verified-email matching (Pass II overhaul). Allow only the application's `/invite/accept`, `/reset-password` and `/overview` redirect URLs.
- RLS calls `internal.staff_role()` and column grants restrict self-service writes. Deactivate accounts instead of deleting identities referenced by clinical history. Staff cannot grant themselves access or edit their role or status.
- The team directory and requests are administrator-only. Invitations run through authenticated Auth administration; role and status changes recheck caller and target in PostgreSQL. Only super-admin can manage admins. The public request form has a [global quota and non-enumerating response](decisions/access-request-retention.md).
- The invitation token is a bearer secret: it is scrubbed from the address bar on landing, kept in tab-scoped `sessionStorage` mirrored to `localStorage` (the mirror survives OAuth redirects and new-tab email confirmation, both of which tab storage does not reliably survive), never placed in OAuth redirect URLs, and cleared from both stores on acceptance, terminal invite states, and account switch. Opening a link never consumes it.
- Cross-tab identity switches resolve the incoming session from the storage event directly (the SDK's own storage sync is not relied on), so a tab can never strand in `initializing` under the previous account's authorization.
- Edge CORS echoes only the configured app/extra origins, plus loopback dev origins solely when the deployment's own app origin is loopback — a production deployment never trusts localhost callers. Every Edge Function authorizes before parsing request bodies.
- Never expose `internal` through PostgREST. Keep audit records off ordinary Data API routes (the Google credential is a fixed Edge secret, not stored OAuth material). The authorized amendment view exposes only clinical revisions.
- Do not log request bodies, patient identifiers, access tokens, credentials or signed links. Platform errors are not clinical audit records.

### Invitation lifecycle

```mermaid
sequenceDiagram
  participant Admin
  participant Edge as clinic-invitations Edge
  participant DB as PostgreSQL
  participant Invite as Invitee browser
  participant Auth as Supabase Auth
  Admin->>Edge: create invitation (admin JWT)
  Edge->>DB: create_clinic_invitation (hash-only token stored)
  DB-->>Admin: plaintext link shown once
  Admin->>Invite: share manually (copy/WhatsApp/email client)
  Invite->>DB: validate_invitation (preview, nothing consumed)
  Invite->>Auth: sign up / Google / passkey (email must match)
  Invite->>DB: accept_clinic_invitation (verified email, one transaction)
  DB-->>Invite: membership activated, token consumed
```

Requesters without invitations use the password-free access-request
path instead; approval there issues an invitation and never provisions
membership directly.

## Privileged actions & session assurance

Sensitive operations — `change_staff` (role/status), invitation
create/regenerate/revoke, `update_clinic_settings`, access-request
resolution, patient-file signing/deletion — require a live Supabase
session, a confirmed email, and the actor's active staff role re-checked
in SQL/Edge on every call; all are audit-logged. They do **not** require
step-up re-authentication (password/passkey re-prompt): a valid session
is full authority for its role.

Threat model and residual risk (assessed Pass II, owner acceptance
pending): the realistic paths to session abuse are device theft with an
unlocked browser, a compromised device, or XSS. XSS surface is minimal
(enforced CSP, no `dangerouslySetInnerHTML` sinks in `src`), sessions use
short-lived access tokens with rotation, and deactivation is immediately
effective server-side (Auth ban + `staff_role()` denial, browser-verified).
Deployment authorization (15 Dec 2026) did **not** constitute acceptance of this risk; it remains an open owner decision. Accepted residual risk: whoever holds a logged-in admin session on an
unlocked device holds admin authority until deactivation. Mitigations are
operational: device lock, passkey sign-in, prompt revocation per
the Super Admin recovery procedure below.

Stronger assurance was evaluated and deferred, not built custom:
Supabase Auth MFA/AAL2 exists natively (`auth.mfa_factors`,
`auth.sessions.aal`), and requiring AAL2 in SQL for super-admin actions is
feasible — but it adds enrollment/lockout complexity to a single-owner
clinic and interacts with break-glass recovery. Revisit if a second
admin is appointed or audit ever shows session misuse. No custom MFA
system will be introduced. An idle "privacy lock" (blur overlay
after N minutes) was likewise considered and deferred: with clinical
data already delivered to the browser it is not a security boundary,
and lockout friction mid-consultation carries its own safety cost.
Revisit only alongside native AAL2, never as a substitute for it.

Bounded suspension (implemented with the reauthentication flow): when
a session expires mid-work with unsaved clinical edits, the workspace
stays mounted inert behind the reauthentication dialog for at most
30 minutes, then is destroyed (cache included). During that window
the previous screen's DOM remains present in the unlocked browser
(visual/`aria-hidden`/`inert` only — DevTools or reader tools can
still read it), which is an accepted residual on shared devices,
bounded by the TTL and by device-lock hygiene. Explicit sign-out,
cross-tab sign-out, blocked/revoked authorization, or a different
sign-in identity always destroy the suspended workspace immediately;
only a re-verified same identity resumes it.

## Super Admin recovery (break-glass)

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
  `docs/GOOGLE_CALENDAR.md`). Revoking old token at Google ends the old grant.
- **Edge Function secrets** (`GOOGLE_*`, R2 credentials, service role is
  platform-managed): restore values from the password manager; names are
  documented in `supabase/functions/_shared/`.

## Observability (existing infrastructure only)

- **PostHog** (project 819325, US Cloud): primary error tracking.
  Browser exceptions are captured through sanitized, manual paths
  only (React boundaries, controlled window handlers, a feature-API
  handled-error bridge) via `src/infrastructure/posthog/`; SDK
  exception autocapture, session replay, heatmaps and performance
  capture are off in both SDK config and project settings. Edge
  exceptions are captured by a small REST adapter
  (`supabase/functions/_shared/posthog.ts`) from the shared envelope
  (no supported PostHog Deno SDK exists). Browser payloads are
  forwarded through the token-validated, origin-locked
  `posthog-tunnel` Edge Function rather than contacting PostHog
  ingestion directly (client blockers drop direct posts). Message
  scrubbing (phone/email/OP numbers), URL collapsing and
  route-template normalization apply before anything is sent;
  expected auth failures are never captured. An unset
  `VITE_POSTHOG_KEY` disables browser reporting entirely
  (local development and tests). Administrators can confirm
  reporting status and send a generic test event from Profile →
  Administration → System details (capability state only, no
  account or patient data). Source maps are uploaded at deploy
  time and deleted from the bundle before deployment — they are
  never public assets. (Sentry was retired in Phase 2 after parity
  verification; see [PostHog](POSTHOG.md).)
- Edge Function errors are also visible in Supabase edge logs
  (structured, redacted); Supabase advisors surface
  security/performance issues; frontend errors are contained by
  error boundaries with sanitized diagnostic reports.
- Deployments are tracked in Cloudflare Pages history and GitHub
  Actions.

## Test environment isolation

Automated tests fail closed against production Supabase endpoints.

- `tests/guard/test-environment.ts` is the single policy. A Supabase URL must be an `http`/`https` loopback endpoint; any environment value naming a hosted `*.supabase.co` or `*.supabase.com` project is refused, and any Supabase-named variable must point at loopback.
- `vitest.config.ts` and the (dormant) `playwright.config.ts` / `tests/e2e/local-supabase.ts` apply it before a test is collected or a browser server starts. `tests/setup.ts` additionally wraps `fetch` and `XMLHttpRequest` so any non-loopback request throws, and re-wraps a stubbed transport.
- The test build (`vite.test.config.ts`) writes only into `.playwright-build` and reads environment files only from `tests/e2e/env`, so a concurrent regular build can neither overwrite its assets nor leak a production endpoint into its bundle. The regular build refuses to write into the test directory, and the test build refuses to write anywhere else. (The Playwright spec suite itself was retired as pre-Phase-12 legacy; see `docs/development/testing.md`.)
- `scripts/lib/local-supabase.sh` refuses a hosted project and any non-loopback API or database host, resolving containers itself rather than through a CLI call that `SUPABASE_DB_URL` can redirect.
- Regression coverage lives in `tests/integration/test-environment-guard.test.ts`.

## Private files and external access

[File operations](EDGE_FUNCTIONS.md) authorize each access before signing. Links are temporary bearer capabilities: deactivation prevents fresh links but does not invalidate an already issued URL before expiry. Do not share links or persist previews. Staging expiry must never target permanent files.

[Calendar invitations](GOOGLE_CALENDAR.md) omit clinical details and use a fixed clinic credential (no OAuth callback endpoints or connection state). A successful API call is not proof of email delivery.

## Permission matrix (Pass II WS2.1)

Verified against live RLS/grants (Pass I) and executable tests on the
isolated stack (`supabase/tests/19_pass2_invariants.sql`, auth-lifecycle
integration tests). "RPC" = enforced inside the SECURITY DEFINER function
with pinned `search_path`; frontend capability checks are usability only.

| Resource / operation | anon | authenticated, no staff row | pending request user | deactivated staff | staff | admin | super_admin | service_role (server) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Patients read | ✗ | ✗ (RLS 0 rows) | ✗ | ✗ | ✓ | ✓ | ✓ | ✓ |
| Patient create/edit | ✗ | ✗ | ✗ | ✗ | ✓ RPC | ✓ RPC | ✓ RPC | ✓ |
| OP-number change | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ RPC | ✓ RPC | ✓ |
| Appointments read / save / transition | ✗ | ✗ | ✗ | ✗ | ✓ RPC | ✓ RPC | ✓ RPC | ✓ |
| Visits create/complete/amend | ✗ | ✗ | ✗ | ✗ | ✓ RPC | ✓ RPC | ✓ RPC | ✓ |
| Treatments & sessions read/write | ✗ | ✗ | ✗ | ✗ | ✓ RPC | ✓ RPC | ✓ RPC | ✓ |
| Patient-file metadata read | ✗ | ✗ | ✗ | ✗ | ✓ (finalized) | ✓ all states | ✓ all states | ✓ |
| File bytes (preview/download URL) | ✗ | ✗ | ✗ | ✗ | ✓ Edge (60s URL) | ✓ | ✓ | ✓ |
| File reserve/finalize/archive | ✗ | ✗ | ✗ | ✗ | ✓ Edge+RPC | ✓ | ✓ | ✓ |
| File permanent delete | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ Edge+RPC | ✓ | ✓ |
| Staff own-profile read/edit | ✗ | ✗ | ✗ | ✗ | ✓ (column-limited) | ✓ | ✓ | ✓ |
| Staff directory / role / status changes | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ (`change_staff`) | ✓ (+ admin-role mgmt) | ✓ |
| Access requests read/decide | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Access-request submission RPC | ✗ after PR-14 | ✗ after PR-14 | via Edge only | via Edge only | via Edge only | via Edge only | via Edge only | ✓ (only path after PR-14) |
| Clinic settings read | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ | ✓ |
| Clinic settings update | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ RPC (+audit) | ✓ RPC | ✓ |
| Audit log (`internal.audit_logs`) | ✗ | ✗ | ✗ | ✗ | ✗ direct; ✓ via `visit_amendments` view | same | same | ✓ |
| Edge: patient-files-r2 | ✗ | ✗ | ✗ | ✗ | ✓ active | ✓ | ✓ | n/a |
| Edge: google-calendar | ✗ | ✗ | ✗ | ✗ | ✓ status/actions | ✓ | ✓ | n/a |
| Edge: submit-access-request | ✓ public, validated + quota RPC | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | executes RPC server-side |
| Invitations create/regenerate/revoke | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ (staff invites) | ✓ (+ admin invites) | ✓ |
| Invitation accept (RPC) | ✗ (must authenticate first; verified email must match) | ✓ only with matching invitation | ✓ only with matching invitation | ✗ deactivated member | n/a (already member) | n/a | n/a |

Deactivation semantics: `internal.staff_role()` requires an active staff
row, so a deactivated user's next database request is denied even with a
still-valid Auth token; Edge Functions re-check active membership per
request. Already-issued signed file URLs remain valid until their short
expiry (60s download / 300s upload) — no new ones can be minted.

## Privacy data inventory (Pass II WS11.3)

| Category | Source | Purpose | Stored in | Access | Processors | Retention / deletion |
| --- | --- | --- | --- | --- | --- | --- |
| Staff account (name, email, phone, role, designation, avatar) | Admin approval / staff editing | Sign-in, authorisation, directory | Supabase Auth + `public.staff` | Self + admins (directory) | Supabase | While account exists; deactivate rather than delete (referenced by clinical audit) |
| Patient demographics (name, OP no., age/DOB, sex, contacts, address, blood group) | Registration by staff | Clinical record identity | `public.patients` (Supabase) | Active staff | Supabase | Clinic retention policy (owner decision, PR-09); archive, never hard-delete |
| Medical alerts, visits, treatments, notes | Clinical workflow | Care record | `public.patients`, `visits`, `treatments`, `treatment_sessions` | Active staff | Supabase | As above; amendments append-only via audit |
| Appointments (+ patient email for invitations) | Booking | Scheduling | `public.appointments` | Active staff | Supabase; Google only when invitations enabled (name/email/time, no clinical notes) | As above |
| Patient files (photos/x-rays/documents) | Upload by staff | Clinical attachments | Cloudflare R2 private bucket; metadata in `public.patient_files` | Active staff via 60s signed URLs | Cloudflare | Lifecycle states in DB; permanent delete is admin-only; no application-managed backup exists (see PR-28) |
| Audit records (actor, action, entity, timestamps) | Automatic on mutations | Accountability | `internal.audit_logs` (never Data-API exposed) | No direct client access; amendments view for staff | Supabase | Retained with clinical record |
| Device preferences (theme, layout, calendar date) | User settings | UX only | Browser local/session storage | This device only | none | Cleared on sign-out locally; no clinical content ever stored here |

Avatar generation is fully local: DiceBear Gaze 3D SVGs are self-hosted
(CC0) with non-identifying seeds; no identifiers leave the device.
No analytics, advertising, or session-recording third parties are used.
