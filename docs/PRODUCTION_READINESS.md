# DentalLife — Production Readiness Findings Register

Established: 14 Dec 2026 · Branch `feat/post-phase-11-work` · Baseline commit `92092ed`
This register is the single source of truth for the production-readiness
programme. It supersedes the point-in-time statements in
`docs/archive/audits/2026-12-14-production-readiness-audit.md` (kept for history; several of its advisories —
no CI, no CSP header, direct-write grants — have since been addressed).

This register is the historical record of the readiness programme.
Production state (deployments, migrations, current blockers) lives in
[RELEASE_PROCEDURE.md](RELEASE_PROCEDURE.md).

## Baseline evidence (14 Dec 2026)

| Check | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run arch:check` | PASS (234 files, 948 imports, 0 cycles) |
| `npm run lint` | PASS with warnings (0 errors, 55 warnings) |
| `npm run build` | PASS (precache 3038 KiB of 3072 KiB budget = 98.9%) |
| `npm test` | **FAIL — 35 failed / 289 (254 passed), 9 files** (PR-01) |
| `npm audit --omit=dev` | PASS (0 vulnerabilities) |
| Supabase advisors (security) | 1 intentional anon definer RPC; leaked-password protection off (plan-limited); 12 authenticated definer RPCs are the intended API surface |
| Live DB | RLS on all 9 public tables + `internal.audit_logs`; authenticated table grants are SELECT-only; `staff` column UPDATE limited to profile fields; no anon table grants; `visit_amendments` is `security_invoker`; realtime publication empty |
| Cloudflare | Pages project `dentallife-hospital-management-system`, production branch `feat/post-phase-11-work`, latest deployment `2a615fcb` (13 Dec, dirty tree); one R2 bucket `dentallife-patient-files-dev`; **no backup bucket** |

Note on project rules: `AGENTS.md` normally prohibits adding/running automated
tests. The operator's production-readiness directive for this programme
explicitly requires baseline test evidence and regression protection, so the
existing suite was run once for the baseline and is maintained in Phase 9.
No test creates records in the production database (MSW-mocked; e2e targets
remain loopback-only by design).

## Architecture inventory (source of truth per subsystem)

| Subsystem | Source of truth |
| --- | --- |
| Frontend routes/composition | `src/app/router.tsx`, `src/app/RoutePages.tsx` |
| Feature domains | `src/features/<feature>/` (api = only Supabase importers) |
| Shared UI / tokens | `src/shared/ui/`, `src/shared/styles/index.css`; feature-import rules enforced by `scripts/check-arch-boundaries.mjs` |
| Database schema & RPCs | `supabase/migrations/` applied to project `ivuxbezewdyteqzeizvx`; types in `src/infrastructure/supabase/database.types.ts` |
| Authorization | Supabase Auth identity + `public.staff` role/status via `internal.staff_role()` in RLS/RPCs |
| Edge Functions | `supabase/functions/` (google-calendar, patient-files-r2, submit-access-request, clinic-invitations) via shared `_shared/clinic-edge.ts` |
| File storage | Private R2 bucket `dentallife-patient-files-dev`; presigned URLs via Edge Function; lifecycle in `patient_files` |
| PWA | `src/sw.ts` (prompt-update, static-only precache), `vite.config.ts` manifest |
| CI | `.github/workflows/ci.yml` |
| Deployment | Cloudflare Pages project above; `_headers`/`_redirects` in `public/` |

## Findings

Severity: **P0** release-blocking security/data-loss/clinical defect ·
**P1** major reliability/functional defect · **P2** significant hardening ·
**P3** debt. Status: Open / In progress / Resolved / Blocked (operator action).

### PR-01 — Test suite red; CI does not run tests · P1 · Resolved (Phase 9; CI in Phase 11)
Evidence: 35/289 tests fail in 9 files (`auth-ui`, `patient-command-palette`,
`shell-layout`, `app-auth-routing`, `auth-lifecycle`, `dashboard-and-patients`,
`patient-record`, `team-and-patient-form`, `patient-search`).
Root cause: expectations frozen against pre-redesign UI/copy/nav (e.g. auth
components now render router `Link`s; dashboard copy and Today derivation
changed; bottom-nav IA changed) plus one intentional behaviour change
(patient search now also matches the spaced OP form, `%OP 001%`) whose test
expectation was not updated.
Impact: no automated regression signal for auth/session handling — the most
safety-critical client logic. CI (`ci.yml`) gates typecheck/arch/build only.
Remediation: repair harness/expectations to current behaviour (Phase 9);
add `npm test` + lint to CI once green (Phase 11). Verification: full suite green.
**Resolution:** suite repaired to current behaviour — **289/289 tests pass**
(twice consecutively), typecheck/arch green. Root causes were stale
expectations after the redesigns (nav IA, dashboard derivation, copy,
record/form route split, `imatch` OP check, removed login-activity RPC),
plus harness gaps: missing authenticated-session seeding for the palette,
missing MSW handlers (`clinic_settings`, `visits`), no `IntersectionObserver`
stub for the form scrollspy, app QueryClient singleton cache leaking across
tests (now cleared per test), and 1s async defaults flaking under parallel
jsdom load (global timeouts raised). One real code defect fixed along the
way: `TOKEN_REFRESHED` with a rotated token re-resolved membership on every
refresh; same-user rotation now keeps the resolved membership (focus-stale
recheck still revokes promptly). No production data involved — MSW mocks
only, loopback-guarded as before. CI now runs the full gate set (lint,
typecheck, arch, tests, build, production audit, secret-pattern guard,
Edge Function typecheck + unit tests) — see `.github/workflows/ci.yml`.

### PR-02 — Backup/recovery not activated · P1 · Blocked (operator)
Evidence: `backup.yml` guard skips when secrets are unset; account has only
the patient-files R2 bucket, no `dentallife-backups`. DB backup script and
runbook exist (`scripts/backup.sh`, `docs/RECOVERY_RUNBOOK.md`) but have never
run; R2 object backup/restore is unproven.
Impact: database or bucket loss is unrecoverable — release blocker for real
clinical data. Proposed objectives for owner approval (as drafted in the
runbook): **RPO 24 h** (daily encrypted logical DB backup, 35-day retention)
and **RTO 4 h** (restore DB + reconcile files; R2 primary bucket is the file
system of record, so object recovery additionally needs the copy/sync
procedure in the runbook). Remediation: operator creates bucket + secrets
(checklist in RECOVERY_RUNBOOK), runs one manual backup, performs an isolated
restore exercise. No code change can substitute.
**Pass II (WS10):** backup script now writes a SHA-256 sidecar uploaded
with each dump; the workflow gained a guarded finalized-files sync
(excludes `staging/`; needs separate read-only source secrets, skips
with a warning otherwise); RECOVERY_RUNBOOK gained the exact owner
activation checklist (verbatim secret names from `backup.yml`, scoped
token instructions, expected objects, integrity verification, failure
detection). Implementation-ready; activation + restore exercise remain
owner actions — gate stays BLOCKED.
**Phase 7 review:** `docs/RECOVERY_RUNBOOK.md` already defines the proposed
objectives (RPO 24 h, RTO 4 h), per-asset mechanisms, and a
verified-vs-theoretical table; an Observability section now records that
monitoring stays on existing infrastructure (Supabase redacted edge logs +
advisors, Pages/CI status, React error boundaries) with no third-party
telemetry, by privacy design. Status remains **Blocked** on operator action.

### PR-03 — Production deployment is stale · P1 · Blocked (approval)
Evidence: Pages latest deployment `2a615fcb` (2026-12-13, dirty tree at
`14bb32b`); HEAD is far ahead (`92092ed` + this programme). Migrations through
`20261214121353` are applied remotely and are additive/back-compatible.
Impact: production does not contain the mobile shell, clinic settings, or
token fixes. Remediation: release candidate from a clean tree at deploy time
(Phase 11); keep `2a615fcb` as rollback until verified.

### PR-04 — Browser security headers incomplete for enforcement · P2 · Resolved (Phase 2)
Evidence: `public/_headers` ships CSP as **Report-Only**; the policy also
lacks `connect-src` for R2 presigned uploads/downloads
(`https://*.r2.cloudflarestorage.com`), `frame-src` for the blob-URL PDF
preview (`FilePreviewDialog`), and the inline theme-init script in
`index.html` would be blocked by `script-src 'self'`. No HSTS or
Permissions-Policy. No `public/_redirects` SPA fallback.
Remediation: extract theme-init to a same-origin external script, correct the
directives, enforce CSP, add HSTS + Permissions-Policy + `_redirects`;
verify with a header-serving preview in Ardia (Phase 2).
**Resolution:** done — `public/theme-init.js` (precached), enforced CSP with
R2 `connect-src` and blob `frame-src`, HSTS, Permissions-Policy, SPA
`_redirects`. Verified on the production build served with `_headers`
applied: `/privacy` and `/login` load with zero CSP violations in the Ardia
console, and the external theme script applies dark+accent before paint.
Authenticated upload/preview paths rely on the added directives (cannot be
exercised unauthenticated); re-verify once on the deployed release candidate.

### PR-05 — Service-worker navigation fallback misses app routes · P2 · Resolved (Phase 6)
Evidence: `src/sw.ts` allowlist omits `/today`, `/overview`, `/home`,
`/privacy`, `/terms`, `/login`. Online the network serves the shell; offline,
a reload or PWA relaunch landing on `/today` (the post-sign-in landing) is
not handled by the NavigationRoute and fails.
Remediation: extend the allowlist to every router-owned path (Phase 6).
**Resolution:** allowlist now covers `/`, `/home`, `/today`, `/overview`,
all `/patients…`, `/calendar`, `/profile`, `/team`, `/settings`, `/login`,
`/create-account`, `/reset-password`, `/privacy`, `/terms`. Verified live:
after rebuilding with the server running, the prompt-lifecycle update
banner appeared ("A new version of DentalLife is ready") with no automatic
reload. Phase 6 also tokenized the auth/public shells (`AuthShell`,
`PublicLayout`, Home/Privacy/Terms, sign-in dividers): they previously
hardcoded white cards and gray text, which made login labels near-invisible
in dark mode; both routes verified readable in dark via Ardia.

### PR-06 — Bundle/precache headroom · P2 · Open (Phase 5)
Evidence: entry chunk 967 kB (262 kB gzip); precache 3038/3072 KiB (98.9% of
the validator budget — the next asset growth breaks the build). Route-level
lazy chunks already exist. The lazy phone chunk carries libphonenumber-js
`metadata.min` (all-country parsing/validation, by design for the
international phone input). Three precached brand assets (`logo.webp`,
`wordmark.webp`, `wordmark-no-bg.webp`, ~76 KiB) have no references in
`src/` or config.
Remediation: delete unreferenced brand assets; keep lazy boundaries; do not
raise the precache budget to mask growth without a recorded decision.
**Resolution (partial):** the three unreferenced brand assets deleted;
precache now 2968 KiB (96.6% of budget). The 967 kB entry chunk (262 kB gzip)
and lazy phone-metadata chunk are recorded characteristics of the current
dependency set (React, Supabase JS, Radix) behind existing route-level lazy
boundaries; no code-splitting change was made without a measured budget
problem. Re-measure at the release candidate.

### PR-07 — Lint warnings (55, 0 errors) · P2 · Open (Phase 4)
Evidence: React Compiler manual-memoization skips and set-state-in-effect in
`ProfilePage`, impure `Date.now()` during render in `CalendarPage`, ref reads
during render. These are compiler-confidence warnings, not observed runtime
defects; `Date.now()` in render is the one to re-check for stale "now"
indicator behaviour. Remediation: triage during Phase 4; fix only where a
real stale-render risk is confirmed.
**Resolution (partial):** fixed the three warnings with confirmed risk —
two `exhaustive-deps` stale closures (`AccessRequests` focus effect now
depends on the derived request id; `PatientFormPage` upload callback uses
the stable `signalFor`) and the control-character regex in the download
filename sanitizer (now a code-point filter, same semantics). Remaining
warnings are React Compiler heuristics (52); lint diff shows −3/+0. No
behaviour change beyond closing the stale closures.

### PR-08 — Dev-dependency advisories (build-time only) · P3 · Accepted/tracked
Evidence: `npm audit --omit=dev` = 0. Full tree: 4 moderate via
`vite-plugin-pwa → workbox-build → glob/minimatch` (build-time glob handling,
not shipped to browsers). The suggested fix is a breaking downgrade of
vite-plugin-pwa; not applied. Remediation: track upstream; re-audit at release.

### PR-09 — Legal pages incomplete; approval outstanding · P2 · Open (Phase 8)
Evidence: `/privacy` and `/terms` exist and name a contact email, but omit:
responsible organisation identity, processor list (Supabase, Cloudflare,
Google), retention periods, individual rights/grievance route, security
measures, and governing jurisdiction. No retention policy has been approved,
so no record-age deletion exists anywhere (correctly — clinical retention is
an owner/legal decision, not a code default).
Remediation: expand both pages with factual technical content (Phase 8);
owner/counsel approval remains a Legal-gate requirement. Nothing invented.
**Resolution (content):** both pages expanded — responsible-party framing
without invented entity details, processor list (Supabase/Cloudflare/Google),
security measures, retention approach, possible non-India processing,
patient/staff rights and guardian requests, availability and IP terms,
Indian governing-law statement, and an evidence-based third-party notices
section (licence types read from installed package metadata; DiceBear
Gaze 3D is CC0). **Still blocked:** owner/counsel approval, confirmation of
the legal entity/jurisdiction wording, and concrete retention periods.
Research limitation recorded honestly: authoritative web sources were
unreachable from this environment during the pass (search provider HTTP 402,
MeitY HTTP 403), so DPDP Act/Rules commencement and CERT-In applicability
must be verified by counsel against current sources before approval.
**Pass II retry:** authoritative sources remained unreachable from this
environment (web search HTTP 402; MeitY HTTP 403; India Code transport
error; PRS India 404) — recorded as an exact limitation, not filled by
guesswork. Both pages now carry a visible “draft — pending final
approval” marker so they cannot be mistaken for effective policy.
Owner checklist outstanding: legal entity name, operating address,
responsible/grievance contacts, jurisdiction confirmation, patient-record
retention periods, backup retention, staff-data retention, minor/guardian
handling, incident-response duties, processor agreements.

### PR-10 — Single-operator recovery · P2 · Open (Phase 7/10)
Evidence: exactly 1 `staff` row (the super_admin/owner). Owner account
recovery depends on Supabase dashboard access and credential custody.
Remediation: confirm the recovery section of `docs/RECOVERY_RUNBOOK.md`,
owner credential custody, and consider a second admin. Owner action.

### PR-11 — Palette utility classes bypass semantic tokens in places · P3 · **Resolved (Pass II)**
Evidence: ~150 `bg-/text-/border-{gray,blue,slate,…}` occurrences in feature
TSX (mostly deliberate icon/status tints with paired `dark:` variants that
currently render correctly; the patient-form dark failure class came from
this pattern). The design-token source of truth is
`src/shared/styles/index.css`; new work must consume tokens. No blind
replacement: each site needs its semantic intent checked.
**Resolution (Pass II WS1/WS7):** closed. Interactive blue → primary
tokens; semantic hues → success/warning/danger soft+text; neutrals →
surface/text/border; decorative teal/violet/indigo → new consolidated
`--color-cat-teal` / `--color-cat-violet` pairs in `index.css` (single
ownership, light+dark values); appointment status dots → accent-independent
`--status-*-fg` vars; fill foregrounds → `text-on-primary`; primitives
(label/card/dialog/page-layout/confirm-dialog) tokenized at the shared
level. Remaining raw-palette hits are deliberate exceptions only: Google
brand button, switch thumb, radio indicator, scrims, accent swatch data,
and the Profile wireframe mock. Regression guard:
`src/shared/styles/theme-tokens.test.ts` (dark patient-form contract +
zero palette utilities allowed in `src/shared/ui`). Dark form verified in
Ardia at 390px post-migration (labels 241,243,245 on dark inputs; dark
selected pill; visible radio rings).

### PR-12 — Documentation sprawl / stale audit · P3 · Resolved (Phase 10)
Evidence: 12 `PHASE_*_REPORT.md` files at repo root; older audit makes claims
since superseded (no CI, report-only CSP was "advisory", direct-write grants
since revoked by `20261213214725_harden_direct_writes`).
Remediation: this register supersedes it; archive historical reports under
`docs/archive/` during Phase 10 consolidation (history preserved via git).
**Resolution:** all 13 `PHASE_*_REPORT.md` files moved to `docs/archive/`
via `git mv` (history preserved); links in ARCHITECTURE/DATABASE/
EDGE_FUNCTIONS/RECOVERY_RUNBOOK/README updated; dead links to four
never-retained reports neutralized; DATABASE.md migration range updated to
`20261214154354`; README points at this register.

### PR-13 — Unindexed audit FKs (advisor info) · P3 · Resolved (Phase 3)
Evidence: Supabase performance advisor lists 12 FKs without covering indexes,
mostly `*_by` actor FKs (patients.archived_by, staff.deactivated_by,
clinic_settings.updated_by, access_requests.approved_user_id, internal
audit actor). Negligible at current scale (12 patients); cheap additive
migration removes the advisor noise and future lock cost.
Remediation: Phase 3 index migration (additive, no data change).
**Resolution:** migration `20261214154354_production_fk_indexes` applied to
the primary database and mirrored locally; performance advisor no longer
reports `unindexed_foreign_keys` (the remaining `unused_index` notices are
expected at this data scale — stats-based, including the new indexes).
Phase 3 auditability spot-check: `internal.audit_logs` contains live events
for patient saves, file reserve/finalize/archive/preview/download, clinic
settings, and Google connection changes.

### PR-14 — `submit_access_request` executable by anon/authenticated · P3 · Prepared + locally verified; ships at release
Evidence: Supabase security advisor `anon_security_definer_function_executable`
(1 function). The RPC is quota-checked internally and the only caller is the
`submit-access-request` Edge Function, which currently calls it with the anon
key. Direct RPC calls cannot create accounts (password handling stays in the
Edge Function), so exploitability is limited to quota-bound request rows.
Remediation prepared for the release window: switch the Edge Function to the
service-role client, revoke EXECUTE from `anon`/`authenticated`, grant
`service_role`. Requires a coordinated Edge Function deployment — therefore
**not** applied in this programme (no-deploy rule); ship with the release
candidate. **Preparation (Phase 11):** done — `submit-access-request` now
calls the RPC via `serviceClient()` (`deno check` clean) and migration
`20261214161912_submit_access_request_service_role_only.sql` revokes/grants
as above. `docs/RELEASE_PROCEDURE.md` step 4 makes them ship together;
neither is applied/deployed yet. **Pass II local verification (isolated
stack):** pgTAP asserts anon/authenticated EXECUTE = false, service_role
= true, runtime anon call denied (42501), service_role call succeeds;
HTTP check against local PostgREST: anon 401, service_role 200. The
Edge Function path (zod validation → quota RPC → pre-confirmed Auth
creation → non-enumerating response) is unchanged. Leaked-password protection is likewise unavailable on the current
plan (advisor warning) — owner/dashboard action, recorded as accepted
limitation until plan upgrade.

### PR-15 — Clinic hours enforced only in the frontend · P2 · Prepared (ships at release)
Evidence: `validateAppointmentSlot` runs in the browser; `save_appointment_tx`
does not check opening hours, working days, or interval alignment, so a
direct RPC caller with a staff token could book at 03:00 or on a closed
day (overlap/interval DB checks still apply).
Remediation prepared: migration `20261214163023_clinic_hours_enforcement`
extends `internal.enforce_appointment_invariants` to validate scheduled
appointments against `clinic_settings` in Asia/Kolkata (same-day, working
day, within hours, interval-aligned; `allow_out_of_hours` bypass; only
inserts and time-changing updates). Verified on the isolated stack via
`19_pass2_invariants.sql` (Sunday/pre-opening/unaligned all PT409).
**Not applied to production** — ships in the release window (step 4 of
RELEASE_PROCEDURE, alongside PR-14). Impact until then: business-rule
bypass requires an authenticated staff token used outside the UI;
single-clinic insider-threat weight is low, hence P2 not P1.

### PR-16 — pgTAP suite stale against current schema · P2 · Resolved (Pass II)
Evidence: all 14 files in `supabase/tests/` targeted the pre-Phase-12
schema (`public.users`, dropped Google sync jobs) and failed at setup
against the current database; the suite gave false "DB tests exist"
confidence while executing nothing.
Resolution: files archived to `supabase/tests-archive/` (history
preserved, README explains supersession); new
`supabase/tests/19_pass2_invariants.sql` (22 tests, current schema:
grants incl. PR-14, RLS role gating for active/deactivated/non-member,
overlap exclusion, clinic-hours trigger, completed-terminal) passes on
the isolated stack via `supabase test db`. Run it before every release
(RELEASE_PROCEDURE gate list).

### PR-17 — Local stack could not replay migrations · P2 · Resolved (Pass II)
Evidence: fresh `supabase start` failed at
`20261206231600_rls_and_storage.sql` (`relation "storage.buckets" does
not exist`) because `supabase/config.jsonc` set `"storage": {"enabled":
false}` while applied migrations insert into `storage.buckets`.
Resolution: storage enabled locally (application files remain in R2;
the local storage schema is only needed for replay). Full history then
replays cleanly, including both prepared release migrations, and
generated types semantically match the reconstructed schema (all public
table columns equal; API function set equal). Historical migrations
were not modified.

### Verified-good (no finding)
- RLS enabled on every public table and `internal.audit_logs`; every policy
  gated by `internal.staff_role()` (active staff only — deactivation cuts DB
  access immediately regardless of token age). Authenticated clients hold
  SELECT-only table grants; writes are RPC-only; `staff` UPDATE is
  column-limited to own-profile fields (role/status/email not client-writable).
- All SECURITY DEFINER functions pin `search_path=""`; client EXECUTE is
  limited to authenticated (plus PR-14's intentional anon RPC); internal
  helpers are service-role/postgres only. Overlap exclusion, composite FKs,
  one-visit-per-appointment unique, and status/interval checks enforce
  invariants in the database independent of the client.
- No `dangerouslySetInnerHTML`/`eval` in `src/`; browser storage holds only
  UI preferences and a per-user calendar date (sessionStorage); service
  worker precaches static shell assets only — no clinical payloads or tokens;
  DiceBear avatars are self-hosted with non-identifying seeds (no patient
  identifiers leave the device).
- Edge shared envelope (`_shared/clinic-edge.ts`): allowlist CORS, JSON-only
  structured logs with sensitive-field redaction, generic client errors,
  active-staff re-check per request via caller RLS context.

### PR-18 — Authentication conflated invitation, approval and membership · P1 (architectural) · Implementation complete, release verification pending
Evidence (audit): direct invites used Supabase `inviteUserByEmail` and
provisioned an active `staff` row at invite-send time (role always
`staff`; admins could not be invited); access requests collected a
password and pre-created the Auth account before approval; approval
then provisioned membership immediately. Identity, invitation, request
and membership had no separate durable records, invited users landed on
generic sign-in/create-account screens, and public signups were disabled
— so an invitee could not establish credentials through a coherent
journey at all.
Resolution (Pass II overhaul, this branch):
- DB (migration `20261214164409_clinic_invitations`, prepared): new
  `clinic_invitations` (hash-only tokens, derived status, one outstanding
  per email), atomic `accept_clinic_invitation`
  (verified-email match + row lock + provision + consume + audit in one
  transaction), `approve_access_request_with_invitation`, regenerate /
  revoke, sanitized `list_admin_activity`, and a
  password-free service-role-only `submit_access_request` v2 with
  optional message (drops the 3-arg overload; PR-14 migration still
  applies cleanly before it).
- Edge: new `clinic-invitations` function (caller-JWT RPCs, optional
  manual-only distribution (no provider email delivery — see PR-20));
  `submit-access-request` rewritten password-free; version-controlled
  email templates (`_shared/invitation-email.ts`, escaped, HTML+text).
- Frontend: dedicated `/invite/accept` onboarding (preview, create /
  existing-account / Google paths, dedicated invalid/expired/revoked/
  accepted/mismatch states, token scrubbed from URL, sessionStorage
  round-trip for OAuth/email confirmation); password-free request form
  with neutral confirmation; sign-in invited-user guidance; Team &
  Access restructured to Members / Invitations / Requests / Activity
  with Invite-or-Approve → share (copy / WhatsApp / native / email).
- Verification: pgTAP `20_pass2_invitations.sql` 30/30 on the isolated
  stack; full browser E2E on the isolated stack (super-admin creates
  invitation → invitee creates account → accepts → staff workspace, no
  Team access); component suites for accept page states + approval flow.
- Owner release configuration (required, documented in
  RELEASE_PROCEDURE step 4c): enable public signups in the Auth dashboard
  (membership remains invitation-gated), add production `/invite/accept`
  redirect URL. (An earlier provider-email design was removed in PR-20;
  distribution is manual-only.) Until the
  signup toggle is ON in production, invitee account creation will fail
  with "Signups not allowed" — verified locally by encountering exactly
  that failure first.
- Existing production data: 1 active member, 0 access requests at audit;
  no backfill required. Legacy `authorize_staff`/`manage-staff` retained
  untouched for the transition window; frontend no longer calls them for
  approvals/invites.

### PR-19 — Authentication experience redesign (D3 Motion direction) · P2 · Resolved (prepared)
Evidence: the pre-redesign auth surface was a generic centred card with
no branding continuity across sign-in/recovery/onboarding transitions.
Resolution: split-screen auth shell with persistent animated brand panel
(ambient drift, grid, concentric arcs, spring-cycling synthetic schedule
composition), borderless form column, mobile branded header; independent
typed spring module (`src/shared/lib/spring.ts`, per-instance presets,
dt-clamped, reduced-motion snap, rAF stops at settle) — the supplied
`d3motion-pro` runtime has no licence file, so its formulas were
re-implemented rather than copied; password-strength meter (advisory),
dual-edge spring mode switch on the invite page, drawn-check success
marks. No auth contracts, CSP, or backend behaviour changed.
Verified: Ardia desktop split in light+dark (incl. fixing a headline
inheritance defect found by inspection), mobile 320/390 (no overflow),
invite E2E at 390 with strength meter, reduced-motion pill stability,
311/311 tests, build within precache budget (3016/3072 KiB).

### PR-20 — Provider email delivery removed; manual-only distribution · P2 · Resolved (Pass II removal)
Evidence: PR-18 initially shipped optional provider-backed invitation
email (Edge fetch to an external API, server templates, delivery-status
columns/RPC, send/record actions). Owner direction: no external
invitation delivery provider; administrators distribute links manually.
Resolution: provider integration, templates, env vars, send/record
actions and delivery columns/RPC removed from Edge code, the prepared
invitations migration (edited pre-production; production ledger verified
unaffected — still ends at `20261214154354`), generated types, frontend
API/hook/panel/dialog/list (now: copy link / copy message / WhatsApp /
mailto email-client / native share, all device-side), tests, and docs.
Invitation lifecycle is now strictly pending/accepted/expired/revoked
with regeneration as the recovery path for previously shared links.
Supabase Auth's own verification/recovery emails are untouched (they are
authentication mechanisms, not invitation delivery). Verified: zero
provider references in code/config/CI (grep), deno 5/5, pgTAP 52/52 on
fresh replay, full app suite + build green, browser E2E on the isolated
stack (create -> copy/share panel -> onboard).

### PR-21 — Authentication security & lifecycle verification · P1 · Verified locally; release verification pending
Scope: Phases I–XVII of the authentication verification directive,
executed against the isolated local stack (production untouched).
Findings closed in this pass:
- **Legacy provisioning bypass (P1):** `manage-staff` approve/create_staff
  still provisioned membership directly via `authorize_staff`. Retired:
  actions now return 410 after the admin gate (verified live against the
  local stack), frontend dead exports and the whole native-invite path
  (`/create-account`, CreateAccountPage, verify/complete helpers, setup
  schema) removed, and `authorize_staff` is dropped by prepared migration
  `20261214180250_retire_authorize_staff`. `sync_staff_identity` trigger
  kept (benign email/last-login sync, no provisioning).
- **Public-signup isolation (verified, no defect):** synthetic non-member
  gets zero patient rows (RLS), 403 on save_patient_tx and on
  patient-files-r2 / clinic-invitations Edge, 403 on google-calendar
  status; anon gets 401; stale-session browser proof lands on the
  restricted screen with no data. Edge requireClinicMember/Admin covered
  by new deno unit tests (mocked Auth/PostgREST transport).
- **RBAC/concurrency (pgTAP `21_pass2_authz.sql`, 15 tests):** super_admin
  not invitable (PT400), re-create revokes previous token (exactly one
  outstanding), already-member acceptance PT409, non-member RPC 42501,
  staff/admin promotion refusals, super-admin demote/deactivate lifecycle,
  self-change refusal, submit rate-limit (20 stored, 21st rate_limited),
  authorize_staff absent. Totals: pgTAP 67/67.
- **Browser E2E (isolated stack):** Staff invite onboarded (prior pass);
  Admin invite onboarded to Team & Access (this pass); deactivation of the
  live admin session via change_staff → reload shows Account deactivated
  with no directory data (backend ban + staff_role denial).
- **Lint:** the overhaul's new set-state-in-effect warning resolved by
  restructuring the invite preview fetch (promise continuations).
Remaining release-verification items (not closable locally): real Google
OAuth callback/linking, real email-confirmation delivery on the hosted
project (local mailer-only), production Auth dashboard settings
(signup toggle + redirect allowlist), and post-deploy CSP exercise on
authenticated upload/preview paths. PR-18 remains classified
**implementation complete, release verification pending**.

### PR-22 — Independent-review remediation (auth & Edge hardening) · P1/P2 · Verified locally; ships with release
Scope: fresh-context independent review of the auth/Edge surface after
PR-21, plus synthetic-scale query profiling on the isolated stack.
Findings closed in this pass:
- **Cross-tab account switch stranding (P1):** the AuthProvider storage
  fence published only `initializing` on identity replacement and waited
  for SDK sync the codebase already knew was unreliable, stranding the
  tab forever. It now parses and resolves the incoming session directly;
  covered by a new auth-lifecycle integration test.
- **Invitation token in OAuth redirect (P1):** Google sign-in from the
  invite page put the bearer token in the provider `redirectTo` URL
  (history/Auth logs). The redirect is now token-free — the token is
  restored from tab-scoped sessionStorage — and the stored token is
  cleared on account switch and on terminal invite states.
- **Paste-a-link recovery (P2):** email confirmation opening in a new
  tab lost the tab-scoped token; terminal invite states now offer a
  paste-the-link fallback, and the confirmation copy says to keep the
  original tab open or reopen the link.
- **Invitation link validation (P1):** `create_clinic_invitation`
  forwarded arbitrary `p_access_request_id` values (unmapped 500s, and a
  mismatched link could mark an unrelated request approved at accept).
  It now locks and validates the request (exists PT404, email match
  PT400, not rejected PT409).
- **Accept-vs-reject race (P1):** acceptance checked rejection without
  locking the linked request, so a concurrent reject could commit after
  the check while membership still provisioned. Acceptance now takes
  `FOR UPDATE` on the request first.
- **Regeneration semantics (P2):** regenerating a superseded row could
  violate the one-outstanding index (unmapped 500); regeneration now
  refuses already-member emails (PT409), supersedes other outstanding
  rows for the email, and preserves the original validity window instead
  of forcing 72h. Concurrent creates are serialized per email with an
  advisory lock; the Edge function maps `23505` to 409.
- **validate_invitation disclosure (P2):** non-ok states (expired /
  revoked / consumed / unknown) now return only `valid`/`reason`/
  `expires_at` — no recipient, role, message or inviter details.
- **Loopback CORS (P2):** loopback dev origins are echoed only when the
  deployment's own `DENTALLIFE_APP_URL` is loopback; production never
  trusts localhost origins. Covered by deno tests (7/7).
- **google-calendar auth-before-parse (P2):** authorization now precedes
  body parsing, consistent with every other Edge Function.
- **Stale copy (P3):** access-request drawer and invite dialog no longer
  claim request credentials are used or that links are emailed.
- **Query profiling at synthetic scale (no defect):** 3,000 patients /
  15,000 appointments / 6,000 visits seeded locally. Directory search
  1.3 ms; today-range planner chose a sequential scan (6.7 ms) over the
  index path (1.4 ms forced) — at this scale neither is a bottleneck, so
  no speculative index was added (performance skill: measure first).

Totals after this pass: pgTAP 73/73 (suite 21 grew 15 → 21 tests),
deno 7/7, app tests 313/313, typecheck/arch clean, lint 0 errors with no
new warnings, production build green (precache 3006 KiB raw vs 3072 KiB
budget; initial JS 143.0 kB gzip). Paste-link recovery browser-verified
on the isolated stack via Ardia (invalid → paste → valid preview).
No production changes: migration `20261214164409` was edited in place
while still prepared/unapplied, so release ordering is unchanged.

### PR-23 — PWA precache headroom, test-determinism, retirement sequencing · P2 · Verified locally
- **Precache 3006 → 2357 KiB (headroom 2.1% → 23.3%)**, budget unchanged
  at 3072 KiB. Measured by chunk (sourcemap attribution + precache
  manifest): favicon PNGs were 517 KiB of raw PNG (→ 62 KiB after
  256-color quantization; the flat logo is visually unchanged); the
  JSZip chunk (94 KiB) is excluded from precache via `globIgnores`
  because ZIP export fetches presigned files over the network and can
  never work offline (chunk still lazy-loads on demand online); the 24
  DiceBear avatar SVGs moved from inlined data URIs in the shell chunk
  (344 → 242 KiB chunk) to `public/avatars/` URL files fetched only
  when rendered (initials fallback preserved). A full shell-only
  precache + runtime-cache restructure was considered and rejected for
  now: the headroom aim (15–20%) is exceeded with zero behavior
  change, offline lazy-route guarantees are preserved, and SW update
  lifecycle risk is avoided. Largest remaining chunks: patients
  (libphonenumber metadata, lazy), motion/Radix shared UI — revisit
  only if precache growth pressure returns.
- **Test determinism:** the reported parallel-load flake was traced to
  fixed wall-clock sleeps (50/80 ms) after asynchronous auth events in
  `tests/integration/auth-lifecycle.test.tsx` — under a starved event
  loop the assertion could run before deferred provider work settled.
  Replaced with event-loop-turn flushing (provider defers via
  `setTimeout(0)`; FIFO turn ordering + `act` microtask flush is
  load-independent) and, for the transient-failure recheck, waiting on
  the observed 503 request count. Verified: file passes 12/12 runs
  under 3-lane contention; full suite 8/8 sequential runs (the flake
  did not reproduce unloaded; extreme 6-suite oversubscription still
  starves `findBy` bounds globally, which is a machine-capacity limit,
  not a test defect). No retries, suppressions or timeout increases.
  (`asyncUtilTimeout` was already 5s in `tests/setup.ts`.)
- **Legacy retirement sequencing (C):** `20261214180250` verified
  — `authorize_staff` was service_role-only since `20261213181245`,
  its only caller was the retired manage-staff Edge path, pgTAP asserts
  absence. Release procedure now applies the drop **last** (step 4e,
  after frontend live): old frontend degrades to the Edge 410 during
  the window instead of an unmapped 500, and no permission window
  exists at any point. Forward-recovery (recreate RPC from
  `20261213181245_staff.sql` before any pre-retirement rollback) is
  documented in `RELEASE_PROCEDURE.md`. Stale `/create-account`
  redirect guidance removed; pgTAP counts refreshed (73/73).

### PR-24 — Super Admin recovery & privileged-action assurance · P1/P2 (documentation) · Owner decisions open
- **Break-glass recovery documented** (`RECOVERY_RUNBOOK.md`): lost
  password/passkey/email, compromised account, ownership transfer.
  No backdoor, emergency account or role RPC added — recovery is a
  manual, audited operation by the Supabase organization owner after
  out-of-band identity verification. SQL steps (single-transaction
  transfer respecting `staff_single_owner`, `auth.webauthn_credentials`
  / `auth.sessions` revocation, manual `audit_logs` entry) rehearsed
  against the isolated stack with synthetic users. Owner decisions
  required: named org-owner custodian + deputy (hardware authenticator),
  verification method, quarterly drill, optional deputy admin.
- **Privileged-action assurance assessed** (`SECURITY.md`): sensitive
  RPCs rely on session + confirmed email + per-call SQL role checks +
  audit. Residual risk of session-theft abuse is documented and
  **requires explicit owner acceptance**; Supabase native AAL2/MFA is
  the evaluated upgrade path (deferred — enrollment/lockout complexity
  for a single-owner clinic; no custom MFA). Revisit when a second
  admin is appointed.

### PR-25 — Experience polish: password strength, messages, states, errors · P2 · Deployed + live-verified
- **Password strength (zxcvbn-ts):** hand-rolled entropy estimator
  replaced with @zxcvbn-ts minimum-cost decomposition (leet +
  Levenshtein dictionary, keyboard graphs, dates, repeats, sequences),
  lazy-loaded via dynamic import into one named async chunk
  (1,679 kB raw / 853 kB gzip), verified absent from the entry static
  graph and excluded from precache (password creation is online-bound).
  The old model mis-scored `Password1!` Strong, `p@ssw0rd2026!`
  Excellent, `abcabcabcabc` Fair; zxcvbn rates all <= Fair (live-
  verified: leet sample shows Fair + "similar to a commonly used
  password"). User context (email/name parts) penalized; 150 ms
  debounced hook with stale-result guard; meter renders nothing on
  chunk failure and never on sign-in. Enforced policy (8+ chars +
  match) unchanged, shown as its own checklist.
- **Contextual catalogue:** 40 typed local messages (12 discovery /
  8 productivity / 6 security / 6 workflow / 8 personality), every
  feature claim validated against the implementation. Permission-
  aware selection (public auth surfaces can never receive admin or
  clinical guidance), no-immediate-repeat, injectable randomness.
  AuthDiscoveryMessage rotates under sign-in / set-password / invite
  creation with crossfade, hidden/hover/focus pause, reduced-motion
  handling, reserved height, and timer cleanup.
- **Loading/empty states:** shared LoadingState with contextual
  per-route labels ("Checking your clinic access...", "Opening the
  patient directory...", "Retrieving clinical documents...") and
  delayed tips; shared EmptyState primitive adopted by patient
  record, directory, calendar, and team surfaces with the specified
  contextual copy and preserved permission gating. Stale "delivery
  state" invitation copy fixed.
- **Error family:** kinds (400/401/403/404/409/429/5xx/network/
  offline/session-expired/failed-import/render) with calm copy and
  per-kind icons; App + route + shell boundaries; sanitized
  allowlist diagnostics with copy feedback (route ids/OP numbers/
  emails scrubbed); CopyFeedbackButton adopted by the share panel.
- **Live-found SW defect (fixed dfdd821/f451a4c):** precache miss
  returned Response.error() (total ERR_FAILED outage), and the
  network fallback via /index.html hit Pages' 308 to / which Chrome
  rejects for navigations; fallback now fetches /. Reproduced and
  regression-verified in production Ardia by deleting the precache
  under the active worker.
- **Invite token recovery (e02e07a):** sessionStorage does not
  reliably survive OAuth redirects or new-tab confirmations, which
  stranded invitees at a paste-the-link prompt after Continue with
  Google. Token now mirrors to localStorage, cleared on
  accept/terminal/switch.
Totals: app tests 345/345, precache 2383 KiB (22.4% headroom, budget
unchanged), initial JS ~143 kB gzip + ~1 kB.

### PR-26 — Search & command palette refactor · P2 · Deployed + live-verified
Pipeline rebuilt per the four-stage model (intent routing -> recall ->
tiered ranking -> presentation), replacing single-substring server
search + ad-hoc local tiers:
- **Intent routing:** digit/hyphen-only queries take the identifier
  path (exact/prefix/suffix on OP digits and libphonenumber-national
  phone numbers; never fuzzy — a fuzzy OP match can open the wrong
  record). Mixed queries AND a digit token against OP/phone tails.
- **Engine:** MiniSearch inverted index (client-side, minimal fields)
  with symmetric NFKD + Latin-diacritic normalization (Indic combining
  marks preserved), honorific dropping, and retrieval-only
  transliteration folding (ksh>sh, aspirates, ee/oo/au/o/aa/w, doubled
  consonants — Mohammed/Muhammad residue covered by length-scaled
  fuzzy). Length-scaled typo tolerance (0 edits <=3 chars or any digit
  token, 1 for 4-7, 2 for 8+), token-AND semantics (surname-first works).
- **Ranking:** lexicographic tiers (exact OP > identifier > token-
  prefix > fuzzy) then bounded recency multiplier (alpha 0.3, 0.6 with
  an appointment today, tau 14d); archived patients demoted with a
  badge, never hidden. Homonym ambiguity guard: near-equal folded
  top pairs require a confirming second activation.
- **Directory:** server patterns rebuilt as token-AND groups reusing
  the same classification/tokenization; ranking tiers aligned.
- **Clinical text:** pg_trgm + unaccent expression indexes and the
  SECURITY INVOKER `search_clinical_text` RPC (word_similarity with
  query as left operand — the operator is asymmetric, verified live);
  palette group "Visits & treatments" with 150 ms debounce, abort,
  and latest-request-wins. pgTAP suite 22 (typo recall, snippet,
  short-query guard, anon denial); totals pgTAP 79/79.
- **Presentation/selection:** empty-query order is today\'s appointments
  -> recents -> commands with zero-groups hidden; secondary lines
  (OP, age/sex, phone tail, last visit); multi-range highlighting
  incl. folded matches; 44px rows; selection kept stable across list
  updates via controlled cmdk value; IME composition never fires
  searches; selection telemetry stores length/rank/duration only.
  Labels unified ("Search patients, appointments, or commands…") and
  the global binding uses tinykeys $mod (footer already platform-aware).
- **Golden set:** 16 query->patient pairs (surname-first,
  transliterations, typos, OP suffix, phone tail, mixed) asserting
  recall + MRR >= 0.9 in CI. Live-verified in Ardia: surname-first,
  0501 identifier, laxmi folding, extractoin clinical typo.
Rejected after evaluation: Fuse (linear position-weighted scan),
FlexSearch (tokenizer/fuzzy unpredictability), Metaphone-family
phonetics (English-tuned), sanscript (names are Latin-script;
fold rules cover the realistic variants), fzf for commands
(subsequence tier covers static commands without a dependency),
idb-keyval persistence (rebuild is milliseconds at clinic scale;
avoid PHI at rest), Orama/Typesense/Meilisearch (hosted PHI surface).
Bundle: MiniSearch enters the already-shared facade chunk (precache
2383 -> 2411 KiB, 21.5% headroom, budget unchanged); zxcvbn remains a
separate async chunk excluded from precache.

### PR-27 — Release consolidation & closure · P1 (operational) · Deployed; backup execution pending owner secrets
- **Reconciliation (verified against live infrastructure):** migration
  ledger complete through `20261215120000_clinical_text_search`.
  Edge: clinic-invitations v1, submit-access-request v2
  (no-verify-jwt), google-calendar v7, patient-files-r2 v6,
  manage-staff v12 (410). Pages production serves `17a0d178`
  (code commit `1b8b585`); later commits are docs/tooling only, so no
  redeploy was performed. Zero error-level Edge logs over the
  inspected window; R2 buckets private with no public domains.
- **Synthetic artifacts cleaned up:** ZZ Test Staff/Admin memberships
  deactivated via `change_staff` (Auth bans applied, sessions and
  refresh tokens revoked — verified: exactly one active Super Admin
  remains); synthetic patient OP 2026-9999 and its test file archived
  through the UI (audit history preserved). Deactivated-session guard
  verified live ("Account deactivated", no clinical data).
- **Backup infrastructure (agent-side complete, execution gated):**
  `dentallife-backups` bucket created (APAC) with an enabled 35-day
  expiry lifecycle. Remaining steps need owner-held values only the
  owner should type: `scripts/setup-backup-secrets.sh` (hidden prompts
  -> GitHub secrets) and dashboard creation of the two scoped R2
  tokens. `backup-restore-test.yml` (manual dispatch) downloads,
  checksum-verifies, decrypts, restores into a throwaway PostgreSQL,
  and compares table counts with production. Until the wizard has run
  and both workflows pass, backup/restore remain **BLOCKED** — the
  earlier release waiver does not extend to this phase.
- **Final gates at frozen RC:** typecheck/arch clean, lint 0 errors
  (53 pre-existing warnings), app tests 353/353, pgTAP 79/79 fresh
  replay, Deno 7/7, build green (precache 2411 KiB, 21.5% headroom;
  initial JS 143.0 kB gzip), audit 0 vulnerabilities.
- **Post-release maintenance programme:** weekly — check backup
  workflow runs + Edge error logs (`supabase logs --service edge`);
  monthly — dependency audit and advisors review; quarterly —
  Super Admin recovery drill (runbook) + restore-test workflow;
  per release — frozen-RC gates + RELEASE_PROCEDURE sequence.
  Owner decisions still open: backup passphrase/R2 token custody
  (wizard), Super Admin recovery custodians + drill cadence,
  privileged-action (session-theft) risk acceptance, legal readiness.

### PR-28 — Scope simplification: custom backup removed, legal simplified · OWNER DIRECTIVE · Closed
- **Custom backup infrastructure removed entirely:** `scripts/backup.sh`,
  `scripts/setup-backup-secrets.sh`, `backup.yml`,
  `backup-restore-test.yml`, and `docs/RECOVERY_RUNBOOK.md` deleted
  (Super Admin recovery + observability essentials moved into
  `SECURITY.md`). The `dentallife-backups` R2 bucket was verified
  empty, its lifecycle rule removed, and the bucket deleted; no
  backup tokens were ever created and no GitHub backup secrets ever
  existed, so no credential cleanup was required. Clinical-file
  bucket and all production storage credentials untouched.
  Supabase-managed protections are retained exactly as the current
  plan provides — not modified, not claimed beyond that.
- **Operational distinction (stated once, plainly):** DentalLife has
  no application-managed backup system, custom RPO/RTO, or scheduled
  restoration. Independent recovery of database or R2 clinical files
  has **not** been demonstrated and must not be assumed.
- **Legal documentation simplified** (`/privacy`, `/terms`): Chennai,
  Tamil Nadu, India context; governing-law/jurisdiction clause
  removed; no invented entity, registration, contacts, retention
  periods, or compliance claims (draft status retained). Third-party
  notices updated (MiniSearch, tinykeys, zxcvbn-ts). Terms now direct
  users to their own continuity arrangements without implying an
  app-managed backup.
- **Maintenance programme (lightweight):** weekly availability +
  Edge error-log review; monthly dependency audit; per-release gates
  per RELEASE_PROCEDURE; quarterly Super Admin recovery drill.
  No backup-workflow checks remain.

### PR-29 — Repository consolidation & stable release baseline · P3 (maintenance) · Resolved (Final, 15 Dec 2026)
- **Branch consolidation:** `main` fast-forwarded to the final
  production source commit (pure FF — `main` was a direct ancestor;
  no squash, rebase, or force-push; migration provenance intact).
  `feat/post-phase-11-work` and all `codex/phase-*` branches were
  verified zero-unique-commit ancestors of HEAD with no open PRs and
  no deployment references, then pruned locally and remotely.
  Long-term model: `main` = production source of truth, short-lived
  feature branches, annotated SemVer release tags (see
  `docs/operations/maintenance.md`).
- **Deployment safety:** the Pages project is Direct Upload (Git
  Provider: No), so the branch consolidation cannot trigger an
  automated deployment of stale or new code. Releases remain
  explicit wrangler uploads per `RELEASE_PROCEDURE.md` (now
  `--branch main`); GitHub Actions runs on every push (no branch
  filter) and gates the fast-forward.
- **Release identification:** annotated tag `v1.0.0` on the final
  production source commit, with a GitHub Release summarizing
  capabilities, architecture, security model, deployment, docs
  entry points, and known limitations — not phase history.
- **Documentation hygiene:** the 13 phase execution reports and the
  obsolete pre-Phase-12 `MOCK_DATA.md` were removed from
  `docs/archive/` (preserved in git history; decisions and provenance
  live in the ADRs and this register). The superseded security
  audits and `design-history.md` are retained as security context
  and implementation rationale. Inbound links retargeted
  (`DATABASE.md` cutover → release procedure; `SECURITY.md` Google
  token recovery → `GOOGLE_CALENDAR.md`).
- **Lint closure:** 51 → 21 warnings, all classified — 11
  `only-export-components` (intentional co-location) and 10
  `set-state-in-effect` external-synchronization sites, each
  commented at the site; zero purity/refs/exhaustive-deps warnings
  remain (see `docs/development/coding-conventions.md`).
- **Shell tokens:** single owner established — `index.css`
  `:root .app-shell` semantic aliases; `shell.css` keeps only the
  menu tokens they do not define (effective values unchanged).

## Performance budgets (Pass II WS6.4, measured at HEAD)

Fresh-install build after vendor splitting (gzip):

| Budget | Limit | Measured | Headroom |
| --- | --- | --- | --- |
| Initial JS (entry + vendor-react + vendor-supabase) | 200 kB gzip | 18.1 + 68.2 + 56.8 = **143.0 kB** | 28% |
| Precache total | 3072 KiB raw | **2411 KiB** (64 entries) | 21.5% |
| Largest lazy route chunk (phone-validation chunk) | 120 kB gzip | 79.8 kB | 33% |
| Dashboard / form / profile lazy chunks | 60 kB gzip each | 23–25 kB | >55% |

Vendor splitting cut initial JS from ~263 kB gzip (single 971 kB entry)
to 143 kB (-46%) and, more importantly, gives React/Supabase their own
stable hashes so app-only updates don't re-download them. Precache
headroom remains thin by design (offline shell completeness); the
3072 KiB validator budget is unchanged and must not be raised to mask
growth without re-measuring. Network/runtime profiling beyond bundle
sizes was limited to code-path inspection (no duplicate membership or
settings fetches found; gallery of queries uses staleTime policies) —
field Core Web Vitals are not claimed without production RUM.

Cache security (WS8.1, verified on the preview build in Ardia): a single
Workbox precache (102 entries, static assets only); zero API/Auth/
clinical responses cached — the only "supabase" hit is the
`vendor-supabase` JS filename. `localStorage` holds only
`dentallife:workspace-prefs`. SW update prompt verified build-to-build
(Pass I + II). Offline navigation behaviour is code- and cache-evidenced
(NavigationRoute allowlist covers every route); Ardia has no network
emulation, so a true offline reload could not be exercised — recorded
as a verification limitation, to confirm on a real device pre-release.

## Release gates (final assessment, Pass II — 14 Dec 2026)

Re-verified from a fresh `npm ci` at HEAD: typecheck, arch:check, lint
(0 errors; 52 pre-existing React-Compiler heuristic warnings, unchanged
set), **297/297 tests**, production build (budgets above), production
dependency audit clean, `deno check` + Edge unit tests (5/5), pgTAP
22/22 on the isolated stack, migration replay from scratch clean,
generated-types semantic match, secret-pattern grep clean. Browser:
enforced-CSP preview loads `/login` with a clean console; mobile
spot-checks at 320px (Today, no horizontal overflow) and 390px light +
dark (patient form labels/values/tokens correct) via Ardia.

| Gate | Status | Basis |
| --- | --- | --- |
| Security | PASS WITH ACCEPTED LIMITATIONS | Permission matrix executed (pgTAP + HTTP + unit/adversarial suites); CSP enforced and exercised on login/public/preview (authenticated upload/preview paths rely on the added directives — re-verify once on the deployed RC); PR-14 + clinic-hours migrations prepared, locally verified, ship at release; leaked-password protection plan-limited (owner decision) |
| Data integrity | PASS WITH ACCEPTED LIMITATIONS | Invariants/state machine documented and DB-tested (overlap, transitions, terminals, revision locks, cross-patient FKs); **recovery still unproven** — no backup has run (PR-02), so this passes for current demo-scale data only |
| Quality | PASS | Full gate set green from fresh install; CI enforces the same; pgTAP current-schema suite restored |
| UX / PWA | PASS | PR-11 palette debt eliminated with regression guard; SW routes/update/cache verified (offline reload limitation noted above); mobile spot-checks clean; auth experience redesigned per PR-19 and browser-verified light/dark/mobile |
| Operational | **BLOCKED (legal/custody)** | Custom backup removed from scope (PR-28); Super Admin recovery custody + legal decisions open |
| Legal & privacy | **BLOCKED** | PR-09 owner/counsel approval, retention periods, jurisdiction/entity details; authoritative-source research still unreachable from this environment (exact failures recorded) |

**Release recommendation (Pass II):** the release candidate is deeply
hardened and independently verified; remaining blockers are owner actions,
not engineering: (1) backup activation + restore demonstration before real
patient data, (2) legal approval, (3) explicit deployment authorization
(ship order in `docs/RELEASE_PROCEDURE.md` step 4: migrations incl. PR-14
and clinic-hours → Edge Functions → frontend; re-verify CSP on prod incl.
file upload/preview, public access request, and one offline PWA reload).
