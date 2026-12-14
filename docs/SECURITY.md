# DentalLife Security Model

## Authentication and authorization

- Supabase Auth verifies identity. `staff.id` is the Auth UUID. No email address or editable token claim confers a role. Public signups are **enabled** so invited users can create their Auth identity during onboarding — but an Auth account alone grants nothing: membership is provisioned only by `accept_clinic_invitation` after verified-email matching (Pass II overhaul). Allow only the application's `/invite/accept`, `/reset-password` and `/overview` redirect URLs.
- RLS calls `internal.staff_role()` and column grants restrict self-service writes. Deactivate accounts instead of deleting identities referenced by clinical history. Staff cannot grant themselves access or edit their role or status.
- The team directory and requests are administrator-only. Invitations run through authenticated Auth administration; role and status changes recheck caller and target in PostgreSQL. Only super-admin can manage admins. The public request form has a [global quota and non-enumerating response](ACCESS_REQUEST_DECISION.md).
- The invitation token is a bearer secret: it is scrubbed from the address bar on landing, held only in tab-scoped `sessionStorage`, never placed in OAuth redirect URLs (provider authorize URLs and browser history must not carry it), cleared on account switch and terminal invite states, and recoverable cross-tab only by pasting the original link. Opening a link never consumes it.
- Cross-tab identity switches resolve the incoming session from the storage event directly (the SDK's own storage sync is not relied on), so a tab can never strand in `initializing` under the previous account's authorization.
- Edge CORS echoes only the configured app/extra origins, plus loopback dev origins solely when the deployment's own app origin is loopback — a production deployment never trusts localhost callers. Every Edge Function authorizes before parsing request bodies.
- Never expose `internal` through PostgREST. Keep audit records and encrypted OAuth material off ordinary Data API routes. The authorized amendment view exposes only clinical revisions.
- Do not log request bodies, patient identifiers, access tokens, credentials or signed links. Platform errors are not clinical audit records.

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
`RECOVERY_RUNBOOK.md` (Super Admin identity recovery).

Stronger assurance was evaluated and deferred, not built custom:
Supabase Auth MFA/AAL2 exists natively (`auth.mfa_factors`,
`auth.sessions.aal`), and requiring AAL2 in SQL for super-admin actions is
feasible — but it adds enrollment/lockout complexity to a single-owner
clinic and interacts with break-glass recovery. Revisit if a second
admin is appointed or audit ever shows session misuse. No custom MFA
system will be introduced.

## Test environment isolation

Automated tests fail closed against production Supabase endpoints.

- `tests/guard/test-environment.ts` is the single policy. A Supabase URL must be an `http`/`https` loopback endpoint; any environment value naming a hosted `*.supabase.co` or `*.supabase.com` project is refused, and any Supabase-named variable must point at loopback.
- `vitest.config.ts`, `playwright.config.ts` and `tests/e2e/local-supabase.ts` apply it before a test is collected or a browser server starts. `tests/setup.ts` additionally wraps `fetch` and `XMLHttpRequest` so any non-loopback request throws, and re-wraps a stubbed transport.
- The browser suite builds through `vite.test.config.ts` into `.playwright-build` and reads environment files only from `tests/e2e/env`, so a concurrent regular build can neither overwrite its assets nor leak a production endpoint into its bundle. The regular build refuses to write into the test directory, and the test build refuses to write anywhere else.
- `scripts/lib/local-supabase.sh` refuses a hosted project and any non-loopback API or database host. Playwright fixture cleanup runs through the container the suite resolved rather than through a CLI call that `SUPABASE_DB_URL` can redirect.
- Regression coverage lives in `tests/integration/test-environment-guard.test.ts`.

## Private files and external access

[File operations](EDGE_FUNCTIONS.md) authorize each access before signing. Links are temporary bearer capabilities: deactivation prevents fresh links but does not invalidate an already issued URL before expiry. Do not share links or persist previews. Staging expiry must never target permanent files.

[Calendar invitations](GOOGLE_CALENDAR.md) omit clinical details. The unauthenticated OAuth redirect requires a single-use, expiring state linked to an administrator. A successful API call is not proof of email delivery.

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
| Staff directory / role / status changes | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ (`change_staff`, Edge approve) | ✓ (+ admin-role mgmt) | ✓ |
| Access requests read/decide | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Access-request submission RPC | ✗ after PR-14 | ✗ after PR-14 | via Edge only | via Edge only | via Edge only | via Edge only | via Edge only | ✓ (only path after PR-14) |
| Clinic settings read | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ | ✓ |
| Clinic settings update | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ RPC (+audit) | ✓ RPC | ✓ |
| Audit log (`internal.audit_logs`) | ✗ | ✗ | ✗ | ✗ | ✗ direct; ✓ via `visit_amendments` view | same | same | ✓ |
| Edge: manage-staff | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ | n/a |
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
| Patient files (photos/x-rays/documents) | Upload by staff | Clinical attachments | Cloudflare R2 private bucket; metadata in `public.patient_files` | Active staff via 60s signed URLs | Cloudflare | Lifecycle states in DB; permanent delete is admin-only; backups expire per lifecycle once enabled |
| Audit records (actor, action, entity, timestamps) | Automatic on mutations | Accountability | `internal.audit_logs` (never Data-API exposed) | No direct client access; amendments view for staff | Supabase | Retained with clinical record |
| Device preferences (theme, layout, calendar date) | User settings | UX only | Browser local/session storage | This device only | none | Cleared on sign-out locally; no clinical content ever stored here |

Avatar generation is fully local: DiceBear Gaze 3D SVGs are self-hosted
(CC0) with non-identifying seeds; no identifiers leave the device.
No analytics, advertising, or session-recording third parties are used.
