# Phase 6 — Authentication, authorization and team management

## Backend security findings

The findings below describe the Phase 6 baseline. Phase 6.1 addresses them in the review branch.

The repository's staff-status handler authorizes the caller and checks the target's role before changing the Auth ban and calling `set_staff_status_tx`. The transaction locks and rechecks the target for super-admin protection, but it does not recheck caller membership or the rule that only a super-admin may change an admin's status. A concurrent role or membership change can make the Edge Function's earlier decision stale. The role-change transaction similarly relies on the caller check outside its transaction.

A separate backend change should revalidate the actor and target under consistent locks at the point of mutation and address reconciliation of the Auth ban with the committed membership status. Phase 6 leaves deployed handlers, permissions, and database contracts unchanged. This finding is from repository source review.

Access approval also provisions the account before its conditional update of the pending request. An overlapping review can leave membership state inconsistent with the final request status. The proposed backend work should reserve the pending request transactionally, make provisioning idempotent and reconcile membership with the recorded decision. Track both findings separately from this frontend change.

## Audit and architecture

The baseline is commit `c8e8493`, the [architecture audit](ARCHITECTURE_AUDIT.md), [architecture rules](docs/ARCHITECTURE.md), [security model](docs/SECURITY.md), [product brief](PRODUCT.md), [design system](DESIGN.md) and [Phase 5 report](PHASE_05_REPORT.md). A-04 covers the login and team boundaries addressed here. A-06 covers the provider, stable routes and shared authorization decisions.

| Concern | Baseline | Phase 6 |
| --- | --- | --- |
| Session and access | `App.tsx` combined session restoration, auth subscriptions, access loading, recovery and route composition. Late access results could survive sign-out or identity changes. | `AuthProvider` owns the lifecycle. It subscribes once per mount, accepts the SDK's initial event and uses one generation per access attempt. Guards receive access through typed context. |
| Routing and navigation | The router depended on email and role. Public workflows inspected `window.location` and setup completion wrote directly to history. | One browser router reads guard state through context. Account setup commits the route handoff synchronously before the lazy workspace loads. Protected pages remain lazy, and route and app error boundaries remain in place. |
| Authorization | App, shell, dashboard and team compared role strings or consumed role copies. OP-number and file controls could offer actions the backend would refuse. | Role tests that confer permission live in the capability model. Shell and dashboard checks use the same model. Directory filters and role badges still compare labels and statuses for presentation. Existing OP numbers are read-only for staff. Saved-file actions check ownership and status before offering or executing a deletion. |
| Login and setup | Four forms shared one card's state. Invite verification could repeat under StrictMode. | The card owns layout and mode selection. Each form owns validation state and its mutation. Invite setup shares verification across effect replay and checks that the invitation email still matches the authenticated session before changing credentials. |
| Team | The page combined fetches, role decisions, filters, queue display, profile details, dialogs and writes. | The page composes the directory, queues and dialogs. A workflow hook rechecks the current target before confirmation, prevents overlapping mutations and ignores superseded or disposed loads. |
| Profile and settings | Both called the mixed auth module. | Profile owns self-profile and avatar persistence. Settings owns Google Calendar connection operations. Profile email and password changes call Auth. |

The initial working tree contained a partial Phase 6 refactor. Three lifecycle regressions failed before the provider was corrected. They covered recovery surviving an in-flight check and token update, account switching withdrawing prior privileges, and cleanup under StrictMode. The seven assertions groups from the former `clinic-auth.test.ts` now run under the corresponding auth, team and profile modules.

The permission-bearing role comparisons were in `App.tsx` (team and settings routes), `ShellLayout.tsx` (administration links), `DashboardPage.tsx` (access-request summary) and `TeamPage.tsx` (promote, demote and status actions). The remaining direct role comparisons in the directory, role formatter and account setup badge describe presentation. The table below maps each UI decision to its backend contract.

## State transitions

| State | Entry and next transitions | Workspace |
| --- | --- | --- |
| Initializing | App mount, a new signed-in identity, completed recovery or sign-out in progress. The latest membership result determines ready or blocked. A missing session determines signed out. | Hidden |
| Signed out | No restored session or a completed logout. Credentials and invitations can establish a session. A recovery event opens password update. | Hidden |
| Recovery | `PASSWORD_RECOVERY` fences off pending access results. Same-user token and user updates preserve recovery. Password completion resumes access resolution. | Hidden |
| Blocked | `current_clinic_access()` returns pending, rejected, deactivated or no usable membership, or the check fails. The user can request another check or sign out. | Hidden |
| Ready | The request resolves to an active member with a known role and clinic. Focus and token changes revalidate the already confirmed account. A changed identity starts unprivileged, and a revoked or failed recheck exits the workspace. | Allowed by capability |

Supabase emits `INITIAL_SESSION` after reading its persisted session. The provider drops a late initial event after an explicit auth event and schedules access queries outside the SDK callback. Membership and login activity use the event's token. Newer auth events, logout and cleanup invalidate older access responses. Login activity is recorded after successful access, once per continuously signed-in identity. Recovery and setup tokens never determine clinic roles.

Existing paths retain their behavior, including `/`, `/patients`, `/patients/new`, `/patients/:id`, `/calendar`, `/profile`, `/team`, `/settings`, `/request-access`, `/login`, `/reset-password` and `/create-account`. Protected routes use a fixed `/patients` fallback. Google Calendar start accepts the Google OAuth authorization origin and path used by the Edge Function.

## Capability matrix

All columns describe active members. Unknown roles and every other auth state receive no workspace capabilities.

| Workflow | Staff | Admin | Super-admin | Backend basis |
| --- | --- | --- | --- | --- |
| Overview, patients and calendar | Yes | Yes | Yes | Active-member RLS |
| Edit a saved OP number | No | Yes | Yes | Patient invariants trigger |
| Read and update own profile and avatar | Own only | Own only | Own only | Profile grants and RLS, avatar object policies |
| Remove saved staged file through the workspace | Own only | Own only | Own only | Workspace uses `delete_own_unfinalized_patient_file` for staged files |
| Remove finalized or archived file | No | Yes | Yes | Admin file-deletion RPC and storage policies |
| List team and access requests, review requests, provision staff | No | Yes | Yes | Admin Edge Function authorization and provisioning RPC |
| Deactivate or reactivate another staff member | No | Yes | Yes | Status handler and transaction |
| Deactivate or reactivate another admin | No | No | Yes | Status handler |
| Promote staff or demote admins | No | No | Yes | Super-admin Edge Function gate and role transaction |
| Change the super-admin or own membership through the team workflow | No | No | No | Handler exclusions and super-admin invariants |
| View or change Google Calendar connection | No | Yes | Yes | Admin Edge Function authorization |

The backend admin file-deletion RPC can also accept staged metadata. The existing workspace routes staged deletions through the own-upload RPC and retains that narrower workflow. Team action eligibility checks target role and active/deactivated status again when the user confirms. The UI never exposes ownership transfer as part of team management.

## API ownership

| New owner | Migrated operations and retained contracts |
| --- | --- |
| `auth/api/auth.ts` | Supabase Auth session events, sign-out, password sign-in/reset/update, email and password change, invite OTP verification, account setup, `current_clinic_access` and `record_login_activity` |
| `team/api/team.ts` | `submit-access-request`, `list-access-requests`, `approve-access-request`, `reject-access-request` and the directory and mutations of `manage-staff` |
| `profile/api/profile.ts` | Self-profile reads and writes, signed `user-avatars` URLs, upload, replacement and removal. Missing update rows are treated as a failure so staged uploads can roll back. |
| `settings/api/settings.ts` | `google-calendar-status`, `google-calendar-connect` and `google-calendar-disconnect` |
| `infrastructure/supabase/functions.ts` | Typed invocation and propagation of Supabase function errors |

The generated database types and the server-side interfaces are unchanged. The former mixed module and compatibility exports are removed.

## Component sizes

Counts use `wc -l` and include blank lines. The decomposition keeps the original control copy, design-system primitives and layout.

| Entry | Baseline | Phase 6 |
| --- | ---: | --- |
| `App.tsx` | 308 | 16, with separate provider (214), router (58), lazy pages (83) and guards (59) |
| `LoginCard.tsx` | 775 | 109, with sign-in (175), recovery request (117), password update (178), access request (179) and shared feedback (33) |
| `CreateAccountPage.tsx` | 426 | 405, with validation moved to the auth form schemas |
| `TeamPage.tsx` | 770 | 114, with directory (299), requests (145), invite (101), confirmation (71) and workflow hook (144) |
| `clinic-auth.ts` | 613 | Removed. Auth, team, profile and settings APIs are 294, 117, 162 and 39 lines. |

## Verification

| Check | Local result |
| --- | --- |
| Lint and architecture | Passed. Zero lint warnings in modified modules. The boundary scan reported 116 production source files, 396 imports and zero cycles. Existing warnings elsewhere are out of scope. |
| Strict TypeScript and production build | Passed with Node 26.14.0 and npm 11.21.3. |
| Vitest with MSW and coverage | 78 tests passed across 19 files. Coverage is about 51% of source lines. Regression tests cover session transitions and stale results, restricted routes, role/target policy, form contracts, duplicate review submission, avatar rollback and Calendar endpoint contracts. |
| Playwright and visual regression | Nine Chromium tests passed against the production build with local Supabase configuration. The original desktop and mobile screenshots passed without baseline updates. Staff, admin and super-admin used synthetic accounts against real local Auth, Edge Functions, RLS and transactions. Browser tests verified sign-in, sign-out after reload, recovery, invite setup, status and role changes, review and provisioning, and profile ownership. |
| Deno | Shared module check and 26 tests passed with Deno 2.9.8. |
| PostgreSQL | All 92 pgTAP assertions passed across three files against the isolated CLI stack. The Phase 6.1 files add the administrative protocol (36) and administrative grants (10) suites to the Phase 6 schema suite (46). |
| Database type drift | Passed with an empty schema type diff against the local stack. |

Reproduce checks from the repository on macOS with Docker running.

```bash
npm run verify
(cd supabase/functions && deno check _shared/*.ts && deno task test)
npx playwright install chromium
supabase start --stack hms-auth-test --eager
SUPABASE_STACK=hms-auth-test supabase test db
SUPABASE_STACK=hms-auth-test npm run db:types:check
SUPABASE_STACK=hms-auth-test npm run test:e2e
```

## Exceptions and remaining risks

- The workspace retains an already verified account during same-user revalidation to preserve in-progress forms. Backend revocation applies immediately. The workspace updates on the next access check.
- Recovery and invitation tests use generated local links. Delivery through production email and live Google consent were outside the isolated test scope. The Calendar client contract is exercised with MSW, and the server's OAuth path is covered by the existing Deno suite.
- Avatar writes compensate for a failed profile update. Storage deletion after a successful replacement is best-effort. The pre-existing clinical file workflow still has separate Storage and metadata operations.
- Phase 6 identified the backend findings above. The Phase 6.1 section records the executed verification, the defect found during it, and the scenarios that remain documented but untested.

## Commits and CI

- `b39400d` — `refactor(auth): centralize access and separate clinic workflows`
- `a19cbbe` — `test(auth): verify clinic roles against local Supabase`
- `19181d6` — `fix(auth): stabilize the account setup handoff`
- `docs(auth): record phase 6 architecture and verification`

The required jobs are frontend validation, Edge Function check and tests, and Supabase migrations/pgTAP/type drift/Playwright. All three jobs passed on the initial Phase 6 code and test commits. [Initial GitHub Actions run](https://github.com/SH1SHANK/DentalLife-Clinic-Management-System/actions/runs/48317111834)

The draft pull request’s Checks tab records all job conclusions against the latest commit. [Phase 6 Checks](https://github.com/SH1SHANK/DentalLife-Clinic-Management-System/pull/1/checks)


## Phase 6.1 — Administrative concurrency

PR #1 remains open for review. The Phase 6.1 migration is forward-only and the frontend payloads and URLs are unchanged. Production approval is required for both the Edge deployment and the migration.

### Transaction protocol

| Operation | Lock and decision boundary | Recovery |
| --- | --- | --- |
| Staff role and status | Lock the single clinic, then caller and target memberships by UUID. Verify the caller's Auth identity, current membership and role before acting. Check current target role and protect the super-admin and self. The status RPC writes the Auth ban and membership in the same PostgreSQL transaction. | Database rollback restores both values after an injected write failure in either order. Repeating an already-applied deactivation preserves an unexpired ban. An explicitly authorized reactivation clears the ban as part of making membership active. |
| Public access review and staff creation | Prepare records a private reservation under the clinic lock and resolves the Auth identity by normalized email. A 60-second lease limits duplicate invitation sends while no identity is visible. Existing active members can be approved without rewriting their profile or role. Once Auth identity exists, finish rechecks the caller, claim, request and exact identity. Membership, approved user ID, reviewer and audit record commit together. | Retrying a pending reservation resumes with the same Auth identity. A success response lost in transit can be recovered from the completed decision. A deactivated or banned account requires separate status resolution. |
| Rejection | A pending request transitions to rejected in one transaction. Rejection invalidates any unfinished claim for the request or unfinished direct-create claim for that email. A finalized approval wins against a later rejection. | A stale finish fails after rejection and cannot create membership. A cancelled invitation may leave an Auth identity with no clinic permissions. A later authorized request can reuse it and handle link delivery through Auth administration. |
| Account setup | The RPC locks and validates the signed-in user's own active membership before writing profile fields. | The caller can retry the same setup if its prior response is lost. The API never accepts a profile role from the client. |

Public access-request states remain pending, approved and rejected. A private claim represents reserved pending work. The Auth invitation takes place outside the decision transaction. A claim carries no authority to grant membership without a fresh reviewer check. SQL grants permit only the service-role Edge path to use the administrative RPCs. The three older staff-write RPCs are removed by the migration.

### Verification

All results below were reproduced locally on the review branch against an isolated local Supabase stack (`supabase db reset`, then the suites below). No command targeted a remote project.

#### Implemented and executed tests

| Suite | Command | Result |
| --- | --- | --- |
| Migration replay | `supabase db reset` | All 18 migrations and the seed applied cleanly on an empty database. |
| Upgrade compatibility | second stack reset to `20261209113624`, synthetic pre-upgrade fixtures, `supabase migration up` | Existing deactivated membership, Auth ban, profile and legacy approved/pending requests preserved. No historical approval IDs were inferred. |
| pgTAP | `supabase test db` | `Files=3, Tests=92, Result: PASS`. |
| Administrative concurrency | `./scripts/test-administrative-concurrency.sh` | 13 scenarios, 76 assertions, all passing. Run twice back to back with zero fixture residue. |
| Auth ban compatibility | `./scripts/test-auth-ban-compatibility.sh` | 10 scenarios, 20 assertions, all passing against the real local GoTrue service. |
| Database type drift | `supabase gen types --lang=typescript` diffed against `src/infrastructure/supabase/database.types.ts` | 0 differing lines. |
| Frontend | `npm run verify` | EXIT 0: lint, `arch:check`, strict typecheck, production build, 78 Vitest tests across 19 files. |
| Edge Functions | `deno check _shared/*.ts && deno task test` | 26 passed, 0 failed. |
| Browser | `npm run test:e2e` | 9 Playwright tests passed against the production bundle and local Auth, including both existing visual baselines. |

#### pgTAP structure

The three files are `00_schema_and_rls.sql` (46 assertions), `06_administrative_protocol.sql` (36) and `07_administrative_grants.sql` (10).

- Fixtures are created as the migration owner inside the test transaction. The suites do not delete fixtures manually; every file ends in `ROLLBACK`, so a failing run leaves no residue and a rerun is clean.
- Administrative RPC calls set `request.jwt.claims` to `{"role":"service_role"}`. The RPCs authorize on the JWT claim, not the PostgreSQL role, so `set role service_role` alone does not satisfy `internal.assert_service_role()` and is not used.
- Every suite asserts its effective role and transaction boundary before exercising privileged paths.
- `07_administrative_grants.sql` separately proves that `anon` and `authenticated` receive `42501` for all five administrative RPCs. Production grants remain least-privilege: only `service_role` holds `EXECUTE`.

#### Concurrency suite synchronization

`scripts/test-administrative-concurrency.sh` replaces the earlier incomplete script. It uses no timing sleeps for coordination and no ordering assumptions:

1. The leader session takes a session-level advisory lock (the gate) as its first statement and holds it until its RPC has acquired the clinic row lock.
2. The launcher polls `pg_locks` until the gate is observed as held, then starts the follower, so the follower can never win the gate.
3. The leader polls `pg_locks` until it observes an ungranted advisory request on the gate, proving the follower is queued.
4. The leader opens the gate and polls `pg_locks` until a backend is blocked on its own transaction ID — the follower is queued behind the clinic row lock. Only then does the leader commit.
5. Every session runs with `ON_ERROR_STOP=1` and a bounded `lock_timeout`; every `psql` process is wrapped in `timeout`. A lost handshake raises a named timeout error instead of hanging.

Both scripts resolve their connection from the running stack through the shared `scripts/lib/local-supabase.sh`, which refuses any non-loopback API host. CI runs the same scripts against the ephemeral stack it starts.

| Scenario | Covered outcome |
| --- | --- |
| Concurrent identical deactivations | One membership transition and one audit entry; both calls succeed. |
| Opposing mutations, both orders | Deactivate-then-reactivate and reactivate-then-deactivate each converge to the second committed state with one audit entry per real transition. |
| Revoked reviewer | An actor demoted mid-flight cannot finalize; the RPC returns `PT403` under the clinic lock. |
| Target promoted mid-flight | A target promoted to admin mid-flight is refused by a non-super-admin actor. |
| Approve/reject, both orders | Approval wins over a concurrent rejection; rejection wins over a concurrent approval. A rejected reservation cannot create an active membership. |
| Superseded reservation | A direct reservation superseded by a later request for the same email cannot finalize membership. |
| Duplicate concurrent provisioning | Two concurrent approvals of the same request yield exactly one membership and one invitation send. |
| Expired invitation lease | A second attempt after the 60-second lease re-sends the invitation instead of blocking forever. |
| Interrupted invitation | An Auth identity created by an invitation whose finalization never ran is reused and finalized by a retry; no membership exists before finalization. |
| Mismatched Auth identity | A finish call naming a different Auth identity than the reservation is refused. |
| Concurrent Super Admin deactivation | Both attempts are refused; the super-admin invariants hold. |

#### Auth ban compatibility

`scripts/test-auth-ban-compatibility.sh` verifies the direct `auth.users.banned_until` write against the real local GoTrue service rather than reasoning about it:

| Check | Observed |
| --- | --- |
| Password grant before deactivation | `200`, access and refresh tokens issued. |
| Existing access token before deactivation | `200`, resolves the user. |
| Deactivation | Membership `deactivated` and `banned_until` written in one transaction. |
| `internal.is_active_clinic_member()` after deactivation | `false` under an authenticated claim for the target. |
| Pre-ban access token after deactivation | `403`, `error_code: user_banned`. |
| New password grant after deactivation | `400`, `error_code: user_banned`. |
| Refresh grant after deactivation | `400`, `error_code: user_banned`. |
| Reactivation | Ban cleared, membership `active`, password grant returns `200` with a session. |
| Shorter existing ban (2 years) | Extended to the protocol duration (99.93 years). |
| Longer existing ban (200 years) | Preserved (199.99 years). |

#### Defect found and fixed during verification

`admin_change_staff` emitted a `staff_deactivated` or `staff_reactivated` audit event on every call, including no-op calls that changed nothing. A repeated or concurrent command therefore fabricated a transition that never occurred, and the audit trail could claim a `from` state equal to its `to` state. The RPC now tracks whether any row actually changed and audits only a real transition. Two pgTAP assertions cover the idempotent repeat and the absence of fabricated entries. The RPC's return shape is unchanged.

#### Documented scenarios without an executed test

These remain described, not proven:

- Email delivery of invitations outside the local stack. Delivery has no exactly-once guarantee and is not asserted by any suite.
- Live Google OAuth consent for Calendar.
- Production GoTrue behaviour for `banned_until` on the hosted Auth control plane. The local suite proves the behaviour on the pinned local release only.

Phase 6.2 consolidates these with the historical-approval and authorization-revalidation risks in [the security model](docs/SECURITY.md#residual-risks).

### CI

The required frontend, Edge and database/Playwright jobs run on the review branch. The database job executes the pgTAP suite, then both integration scripts, then type drift and Playwright. [PR #1 checks](https://github.com/SH1SHANK/DentalLife-Clinic-Management-System/pull/1/checks)

### Remaining risks and rollout

- Invitation delivery can be interrupted separately from database commit. A delayed delivery response can outlive the invitation lease, so mail delivery itself has no exactly-once guarantee. The review flow avoids deleting Auth identities automatically. A missing or expired link requires authorized email recovery, even if membership finalization succeeds.
- The atomic status change depends on the GoTrue `banned_until` column and migration-owner write permission. Production compatibility has not been exercised. See the migration preflight and the rollout notes in [the security model](docs/SECURITY.md#administrative-writes).
- A failed status transaction returns an error and preserves the previous committed state. Administrative changes issued through a separate Auth control plane can still create drift. The next explicitly authorized status command reconciles it. Existing access JWTs are denied by membership checks while deactivated.
- Historical approvals from the previous workflow are retained. Where they have no recorded approved user ID, the new protocol requires an active matching identity before returning a successful replay. A historical inconsistency needs a separate, explicit review.
- One local browser run was stopped after a concurrent regular build overwrote its shared assets. It may have attempted a sign-in with synthetic credentials against the hosted Auth endpoint. No administrative call, data migration or Edge deployment targeted production. Subsequent tests used segregated assets and local endpoints. Phase 6.2 removes the conditions that allowed it.

## Phase 6.2 — Test environment isolation and phase closure

Phase 6 and Phase 6.1 are approved for repository integration. This section records the guard that closes the asset-collision and endpoint-exposure conditions described above.

### Guard

`tests/guard/test-environment.ts` is the single fail-closed policy for automated tests.

- A Supabase URL must be an `http` or `https` loopback endpoint. Hosted `*.supabase.co` and `*.supabase.com` endpoints, lookalike hosts such as `127.0.0.1.evil.example`, credentialed hosts, non-HTTP schemes and unusable values are refused with `TestEnvironmentError`.
- `assertIsolatedSupabaseEnv` scans every environment value that parses as a URL: no value may name a hosted Supabase project, and any Supabase-named variable must point at loopback.
- `vitest.config.ts` and `playwright.config.ts` apply the policy at config load, so a run aborts before a test is collected or a browser server starts. `tests/e2e/local-supabase.ts` applies it to the endpoint resolved from `supabase status`.
- `tests/setup.ts` asserts `import.meta.env` and wraps `fetch` and `XMLHttpRequest` so any non-loopback request throws. The wrapper re-wraps a stubbed transport, so a test cannot bypass it by replacing the global.
- The Playwright context aborts every request to a non-loopback host, replacing the earlier rule that only blocked Supabase-shaped paths on other origins.
- `scripts/lib/local-supabase.sh` now refuses a hosted project explicitly, in addition to its existing non-loopback API and database host checks.
- Playwright fixture cleanup runs through the database container the suite resolved instead of `supabase db query`, which `SUPABASE_DB_URL` could redirect to a remote project.

### Build artifact isolation

`vite.test.config.ts` composes the shared base config with its own guard. The test build writes to `.playwright-build` and reads environment files only from `tests/e2e/env`, so `.env.local` in the repository root — which names the hosted project — is never loaded. The regular build refuses to write into the test directory, and the test build refuses to write anywhere else. A test build with a hosted `VITE_SUPABASE_URL` fails at `configResolved`.

### Regression coverage

`tests/integration/test-environment-guard.test.ts` adds 43 tests: URL policy, environment scan, request guard, the installed network guard including a stubbed transport, build isolation, wiring assertions for both Vite configs and both test runners, a repository scan proving that no automated test surface names a hosted Supabase endpoint, the shell resolver exercised with a stubbed `supabase` and `docker` on `PATH`, and an assertion that the Edge Function test task still runs without network permission.

### Verification

All results below were reproduced locally against the isolated local Supabase stack. No command targeted a remote project.

| Suite | Command | Result |
| --- | --- | --- |
| Frontend | `npm run verify` | EXIT 0: lint (16 pre-existing warnings, 0 errors), `arch:check`, strict typecheck, production build, 121 Vitest tests across 20 files. |
| Migration replay | `supabase db reset` | All migrations and the seed applied cleanly. |
| pgTAP | `supabase test db` | `Files=3, Tests=92, Result: PASS`. |
| Administrative concurrency | `./scripts/test-administrative-concurrency.sh` | 76 assertions, all passing. |
| Auth ban compatibility | `./scripts/test-auth-ban-compatibility.sh` | 20 assertions, all passing. |
| Database type drift | `npm run db:types:check` | Empty diff. |
| Edge Functions | `deno check _shared/*.ts && deno task test` | 26 passed, 0 failed. |
| Browser | `npm run test:e2e` | 9 Playwright tests passed against the isolated build, including both visual baselines. |

Fail-closed behaviour was also exercised directly, outside the suite:

| Attempt | Result |
| --- | --- |
| `vitest` with `SUPABASE_URL` naming the hosted project | Startup error before any test file loaded. |
| `vite build --config vite.test.config.ts` with a hosted `VITE_SUPABASE_URL` | Refused by `hms:test-build-guard`. |
| `vite build --config vite.test.config.ts --outDir dist` | Refused by `hms:test-build-guard`. |
| `vite build --outDir .playwright-build` | Refused by `hms:regular-build-guard`. |
| `playwright test` against a stack reporting a hosted `API_URL` | Refused before the browser server started. |
| Isolated test build with no environment | Built into `.playwright-build` with no hosted project reference in the bundle. |

### Residual risks

Hosted Auth compatibility, invitation delivery, historical approval consistency and authorization revalidation are recorded in [the security model](docs/SECURITY.md#residual-risks). None of them is proven by an executed test.

### Status

PR #1 is marked ready for review. It is not merged and nothing is deployed: the Phase 6.1 migration and Edge Functions still require separate approval and staging compatibility verification. Phase 7 has not started.
