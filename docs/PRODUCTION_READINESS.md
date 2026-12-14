# DentalLife — Production Readiness Findings Register

Established: 14 Dec 2026 · Branch `feat/post-phase-11-work` · Baseline commit `92092ed`
This register is the single source of truth for the production-readiness
programme. It supersedes the point-in-time statements in
`PRODUCTION_READINESS_AUDIT.md` (kept for history; several of its advisories —
no CI, no CSP header, direct-write grants — have since been addressed).

Nothing in this programme deploys. Frontend deployment and Edge Function
deployment both require the operator's explicit final release approval.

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
| Edge Functions | `supabase/functions/` (google-calendar, manage-staff, patient-files-r2, submit-access-request) via shared `_shared/clinic-edge.ts` |
| File storage | Private R2 bucket `dentallife-patient-files-dev`; presigned URLs via Edge Function; lifecycle in `patient_files` |
| PWA | `src/sw.ts` (prompt-update, static-only precache), `vite.config.ts` manifest |
| CI / backup | `.github/workflows/ci.yml`, `.github/workflows/backup.yml` + `scripts/backup.sh` |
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

### PR-10 — Single-operator recovery · P2 · Open (Phase 7/10)
Evidence: exactly 1 `staff` row (the super_admin/owner). Owner account
recovery depends on Supabase dashboard access and credential custody.
Remediation: confirm the recovery section of `docs/RECOVERY_RUNBOOK.md`,
owner credential custody, and consider a second admin. Owner action.

### PR-11 — Palette utility classes bypass semantic tokens in places · P3 · Open (Phase 4/6)
Evidence: ~150 `bg-/text-/border-{gray,blue,slate,…}` occurrences in feature
TSX (mostly deliberate icon/status tints with paired `dark:` variants that
currently render correctly; the patient-form dark failure class came from
this pattern). The design-token source of truth is
`src/shared/styles/index.css`; new work must consume tokens. No blind
replacement: each site needs its semantic intent checked.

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

### PR-14 — `submit_access_request` executable by anon/authenticated · P3 · Prepared for release window (Phase 11)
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
neither is applied/deployed yet. Leaked-password protection is likewise unavailable on the current
plan (advisor warning) — owner/dashboard action, recorded as accepted
limitation until plan upgrade.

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

## Release gates (final assessment, Phase 12 — 14 Dec 2026)

Re-verified at HEAD `5e4c5a0` on top of programme commit `92092ed`:
fresh production build (precache 2973 KiB of 3072 KiB budget), lint
0 errors (52 pre-existing compiler-heuristic warnings, unchanged set),
typecheck/arch pass, full test suite 289/289 (twice), production
dependency audit clean, Edge Functions `deno check` + unit tests pass.
Live re-inspection: Supabase security advisors report only the three
known items (intentional anon RPC = PR-14, authenticated definer API =
intended surface, leaked-password protection = plan limit); remote
migrations end at `20261214154354` (PR-14 correctly unapplied); Pages
production unchanged at `2a615fcb`; R2 still has only the patient-files
bucket. Final build served with `_headers` applied loads `/login` in
Ardia with a clean console under the enforced CSP.

| Gate | Status | Basis |
| --- | --- | --- |
| Security | PASS WITH ACCEPTED LIMITATIONS | RLS/RPC posture verified live; CSP enforced and verified locally (re-verify on deployed RC incl. upload/preview); PR-14 prepared to ship with RC; leaked-password protection unavailable on current plan (owner/platform decision) |
| Data integrity | PASS WITH ACCEPTED LIMITATIONS | DB invariants, constraints, indexes and audit coverage verified live; **recovery unproven** — no backup has ever run or been restored (PR-02), so this gate passes only for the current demo-scale data, not for real clinical records |
| Quality | PASS | typecheck, arch, lint (0 errors), 289/289 tests, production build, prod audit clean, deno checks green; CI enforces the same gates |
| UX / PWA | PASS WITH ACCEPTED LIMITATIONS | SW navigation + prompt update verified; auth/public dark surfaces fixed and verified; residual PR-11 palette-class debt in feature components (renders correctly today; tokenize opportunistically) |
| Operational | **BLOCKED** | PR-02: backup bucket/secrets + isolated restore exercise (operator); PR-10: owner recovery custody confirmation |
| Legal & privacy | **BLOCKED** | PR-09: owner/counsel approval of expanded pages, concrete retention periods, jurisdiction wording, DPDP/CERT-In verification against current authoritative sources |

**Release recommendation:** the codebase is a verified release candidate.
Deployment remains blocked on (1) explicit release authorization,
(2) backup activation + restore demonstration before real patient data
(PR-02), and (3) legal approval (PR-09). Ship order and rollback are in
`docs/RELEASE_PROCEDURE.md`; PR-14 ships in the same window (step 4).
