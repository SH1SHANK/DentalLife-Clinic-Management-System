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
| Playwright and visual regression | Six Chromium tests passed against the production build with local Supabase configuration. The original desktop and mobile screenshots passed without baseline updates. Staff, admin and super-admin used synthetic accounts against real local Auth, Edge Functions, RLS and transactions. Browser tests verified sign-in, sign-out after reload, recovery, invite setup, status and role changes, review and provisioning, and profile ownership. |
| Deno | Shared module check and 26 tests passed with Deno 2.9.8. |
| PostgreSQL | All 43 pgTAP assertions passed against the isolated CLI 3.5.0 stack. Five new assertions exercise saved OP numbers and staged/admin file permissions. |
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
- Phase 6 identified the backend findings above. The Phase 6.1 section documents the reviewed repository changes and pending production rollout.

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

| Check | Evidence |
| --- | --- |
| Authorization and scheduling | Independent PostgreSQL sessions deliberately hold the clinic lock. Tests wait for `pg_blocking_pids` to identify the blocked API transaction before committing the first action. The suite covers caller demotion and deactivation, target promotion, revoked-reviewer finalization, approval and rejection winning in both orders, and opposing status changes. |
| Failure and retry | Local Auth creates an actual invited identity and the test stops before membership finalization. Retrying through Edge resumes the reservation. Duplicate approvals and direct provisioning retain one membership. Temporary SQL triggers inject write failures on both sides of the status transaction and assert rollback. The Auth password endpoint confirms the committed ban becomes effective. |
| Migration replay and upgrade | A fresh local reset applied the migration chain. A second local stack reset to `20261209113624`, received synthetic pre-upgrade fixtures and ran `supabase migration up`. The upgrade preserved the existing deactivated membership, Auth ban, profile and legacy approved and pending requests. No historical approval IDs were inferred during migration. |
| Frontend | `npm run verify` covers lint, architecture, strict typecheck, production build and 78 Vitest tests. |
| Edge and PostgreSQL | Deno check and 26 tests. Local pgTAP includes 46 assertions, with service-only RPC grants and private reservation checks. Generated types match the migrated local schema. |
| Browser | Nine Playwright tests against the production bundle and local Auth, including both existing visual baselines. The browser suite has its own build output and blocks non-local Supabase endpoints. |
| CI | The required frontend, Edge and database/Playwright jobs run on the review branch. [PR #1 checks](https://github.com/SH1SHANK/DentalLife-Clinic-Management-System/pull/1/checks) |

### Remaining risks and rollout

- Invitation delivery can be interrupted separately from database commit. A delayed delivery response can outlive the invitation lease, so mail delivery itself has no exactly-once guarantee. The review flow avoids deleting Auth identities automatically. A missing or expired link requires authorized email recovery, even if membership finalization succeeds.
- The atomic status change depends on the GoTrue `banned_until` column and migration-owner write permission. Production compatibility has not been exercised. See the migration preflight and the rollout notes in [the security model](docs/SECURITY.md#administrative-writes).
- A failed status transaction returns an error and preserves the previous committed state. Administrative changes issued through a separate Auth control plane can still create drift. The next explicitly authorized status command reconciles it. Existing access JWTs are denied by membership checks while deactivated.
- Historical approvals from the previous workflow are retained. Where they have no recorded approved user ID, the new protocol requires an active matching identity before returning a successful replay. A historical inconsistency needs a separate, explicit review.
- One local browser run was stopped after a concurrent regular build overwrote its shared assets. It may have attempted a sign-in with synthetic credentials against the hosted Auth endpoint. No administrative call, data migration or Edge deployment targeted production. Subsequent tests used segregated assets and local endpoints.
