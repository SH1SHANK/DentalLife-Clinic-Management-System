# Phase 11.8 — Authentication, Authorization and Error Experience Report

Branch: `codex/phase-11-product-experience` (PR #9). No backend migrations,
no new dependencies, no Edge Functions. Membership/RLS and the transactional
admin protocols are untouched.

## 1. Authentication architecture audit

Lifecycle reviewed end-to-end (provider, guards, API adapter, forms, account
setup, recovery, access requests, session/token events, multi-tab, PWA
resume). Existing generation fencing and the Supabase-lock deferral were sound
and are preserved. Defects found — all now addressed or explicitly documented:

| # | Defect | Impact |
| --- | --- | --- |
| D1 | `rpcClinicAccess` returned `null` on **any** RPC error; `resolveClinicAccess` fabricated an "unauthorized" row; the provider's catch was unreachable | Backend outage presented as "Clinic Access Required"; the blocked screen offered no retry except for `pending` — a primary source of the intermittent unexplained redirects |
| D2 | Every window `focus` re-resolved membership (`refreshAccess` unthrottled) | RPC on every focus; a transient failure on focus kicked a valid user to the blocked screen (D1) |
| D3 | `TOKEN_REFRESHED` fell through to full re-resolution | Unnecessary RPC per rotation (cache itself survived via the 11.7 identity fence) |
| D4 | No distinction between user sign-out and session expiry/revocation | Bare sign-in form after expiry; no explanation, drafts vanished silently |
| D5 | Cross-tab sign-out/account-switch did not reliably reach open tabs (verified by E2E: an editing tab kept rendering the workspace after another tab signed out) | Stale protected UI in other tabs/instances |
| D6 | Invalid/expired email-link callbacks landed on a bare sign-in with no explanation (hash errors were parsed and discarded by the SDK) | Unexplained recovery failures |
| D7 | `RequireCapability` silently redirected (e.g. staff → `/team` ⇒ `/patients`) | Looked like a routing accident; indistinguishable from a bug |
| D8 | Unknown paths redirected to `/patients` | No not-found surface; hid typos and broken links |
| D9 | Access-request `rate_limited` outcome surfaced as a generic network error | Misleading feedback exactly when the user should wait |
| D10 | Role/membership data could go stale indefinitely while `ready` if focus-refresh kept failing into D1 | Now: keep-ready on transient failure (backend RLS still enforces), re-verify when stale |

## 2. State-transition specification

Discriminated union, strengthened without new flags-as-state:
`initializing` (session restore and first authorization resolution) →
`signed_out` (with optional `reason: "expired"`) / `recovery` /
`blocked{reason}` / `ready`. New blocked reasons distinguish denial from
unverifiability: `unavailable` (network/5xx/timeout) and
`verification_failed` (other resolution failures) vs `pending`, `rejected`,
`deactivated`, `unauthorized`. Transitions:

- Any auth event → generation-fenced resolve (deferred past the SDK lock);
  stale resolutions are discarded by generation, as before.
- `TOKEN_REFRESHED` (same user): session pointer updated only — no
  re-resolution, no cache clear (§4 below).
- `SIGNED_OUT`: if a session existed and this tab did not initiate sign-out,
  `signed_out{reason:"expired"}`; an earlier storage-fence expiry is never
  downgraded.
- Resolution failure: 401-class → `signed_out{expired}`; transient failure
  while `ready` → stay `ready` (documented tradeoff; RLS enforces on data);
  otherwise fail closed to `blocked{unavailable|verification_failed}` with a
  working **Check status** retry (now shown for every blocked reason).
- Focus: re-verify only when the last successful resolution is >5 min old
  (E2E-verified: routine focus issues zero membership requests).
- Other-tab storage events (§6): token removal → `signed_out{expired}`;
  token replacement by another user → `initializing` + re-resolve.
- Recovery: `PASSWORD_RECOVERY` → `recovery` (update form for any path);
  post-update completion re-runs ordinary membership resolution — a recovery
  session for a non-member lands on the blocked screen, never the workspace.
  `/reset-password` is now an explicit route that redirects to `/` once
  authorized.
- Sign-out during resolution cancels via generation bump; sign-out failure
  restores the prior state and surfaces an error (unchanged sound behavior).

## 3. Race-condition findings

The intermittent redirects traced to D1+D2+D3 above: focus/rotation-triggered
re-resolutions whose transient failures collapsed into "unauthorized".
Deterministic regressions in `tests/integration/auth-lifecycle.test.tsx` now
cover: initial 502 → `blocked:unavailable` (not unauthorized); 401 →
`signed_out:expired`; token rotation → zero membership requests; transient
failure on stale-focus recheck → session stays ready; immediate focus → no
recheck, stale focus → recheck applies revocation. Generation fencing and the
deferred-resolution pattern are unchanged.

## 4. Query-cache fencing verification

Phase 11.7's fence keyed on user+clinic+role (never the token), so ordinary
rotation already preserved caches; 11.8 removes the redundant RPCs that
accompanied rotation. New component tests
(`tests/component/auth-cache-fence.test.tsx`) prove: same identity → cache
intact; account switch, role change, and authorization loss → all protected
query state cleared and late responses fenced. Signed URLs keep the 240s
stale policy vs 300s server expiry from 11.7.

## 5. Visual transformation

`LoginCard`'s half-screen plum panel (mostly empty at desktop sizes) and the
duplicated split layout in account setup are replaced by one shared
`AuthShell`: centered card on the app surface, slim plum brand accent, brand
lockup, consistent 420px measure, plum reserved for branding, clinical blue
actions inside forms. Used by sign-in, forgot/update password, access
request, account setup, and access-denied screens. Before/after:
`docs/phase-11/auth-before/` vs `auth-after/` (sign-in and access-request at
1280px and 390px). Inputs already used 16px text below `md` (no iOS zoom);
autocomplete attributes were already correct and are retained.

## 6. Account lifecycle verification

- **Sign-in:** duplicate-submit guard (synchronous ref, Enter+click safe),
  generic credential errors (unchanged mapping; account existence never
  disclosed), password cleared on failure while email is retained (E2E
  mobile test), show/hide password with `aria-pressed`.
- **Access request:** email normalization (trim+lowercase in the API layer),
  generic confirmations from the privacy-preserving RPC short-circuits
  (existing members/pending emails indistinguishable), and the
  `rate_limited` outcome now surfaces its real message instead of a fake
  network error (unit test). Abuse/retention decision package:
  `docs/ACCESS_REQUEST_DECISION.md` — global 20/5-min anonymous quota,
  bounded ≤5,760 rows/day worst case, self-healing windows; options A–D with
  a recommendation (retention job + monitoring first; Turnstile only on
  observed abuse). **No CAPTCHA, tracking, paid infra, or destructive
  retention was introduced; the decision is the operator's.**
- **Invitations/setup:** link verification (hash errors, OTP type checks,
  single-use semantics via Supabase) unchanged; `complete_my_account_setup`
  is server-side idempotent (profile-field update under actor lock), so an
  interrupted setup (password saved, RPC failed) can be safely retried by
  reopening the session/link — messaging says exactly that. The arbitrary
  900ms completion delay was replaced with a paint-synced handoff.
- **Recovery:** generic enumeration-safe request message (unchanged),
  callback errors captured before SDK URL-stripping
  (`authCallbackError` in the Supabase client module — presence/type only,
  never tokens) and explained on the sign-in screen; expired-token 401s
  during resolution end as `signed_out{expired}`; recovery never bypasses
  membership resolution. No recovery material is logged or toasted.

## 7. Authorization & access-denied experiences

`RequireCapability` now renders an explicit **Access restricted** screen
(generic copy, no resource-existence disclosure) with safe recovery actions
(Overview/Patients when permitted, Sign out) instead of silent redirects;
unknown paths render a **Page not found** screen with the same recovery
pattern. Unauthenticated, unauthorized, missing-membership, deactivated,
expired, and unverifiable states each have distinct surfaces/copy (§2).
Capability checks remain usability controls; backend RLS/RPCs enforce.

## 8. Error classification & recovery matrix

New `src/shared/lib/errors.ts` classifier (kinds: validation, auth,
authorization, not-found, conflict, rate-limited, offline,
backend-unavailable, timeout, uncertain-mutation, file-failure,
stale-version, unexpected) — status/code/message patterns in, safe generic
message + retryable flag out; raw backend text never reaches the UI.
Adopted at the patient-record and profile boundaries this phase (feature
surfaces keep their own recovery actions). Shared `ErrorState` surface
(page/inline variants) backs the app/route error boundaries.

| Kind | Primary surface | Recovery |
| --- | --- | --- |
| validation | inline field/form errors | fix input (values retained) |
| auth | sign-in screen + expiry notice | reauthenticate |
| authorization | access-restricted / blocked screens | contact admin, sign out, permitted routes |
| not-found | page not found; record error | return to list/overview |
| conflict | form-level message (existing revision flow) | reload/reconcile — never blind retry |
| rate-limited | form-level message | wait and retry |
| offline / backend-unavailable | connectivity banner + feature retry | reconnect, retry safe read |
| timeout | feature retry | retry safe read |
| uncertain-mutation | form message (11.7) | reload record to reconcile |
| file-failure | upload progress/error + retained staging | resume/retry same operation |
| stale-version | update prompt (registry-gated) | finish work, then reload |
| unexpected | ErrorState page | try again / reload |

## 9. Session expiry during clinical work (§14)

Verified by E2E: a dirty patient form in tab A fails closed to the explained
sign-in when tab B signs out; the expired notice states unsaved changes were
not saved. Drafts are **discarded, never persisted** — safe cross-session
restoration is not guaranteed by the current architecture, so per spec the
limitation is communicated rather than papered over. The same provider/fence
machinery covers appointment, team, settings, and upload surfaces (all data
reads/writes are authorized server-side per request).

## 10. PWA & HTTP-cache findings

- HTTP caching inspected independently of Cache Storage (carried from 11.7,
  re-verified): preview/static hosts serve `sw.js` and `index.html` with
  `Cache-Control: no-cache`; authorized PostgREST responses carry no
  `Cache-Control` locally — authenticated responses are not stored by shared
  caches and our SW never caches them. Explicit API cache headers remain a
  hosting-layer decision (documented risk, unchanged by 11.8).
- Update coordination: abandoned peers expire after 6s of heartbeat silence
  (unit-tested) so a closed/suspended client cannot block updates forever;
  an active peer that misses a readiness request still blocks (unit-tested).
  Old clients keep their controlling worker and versioned precache until the
  new worker activates (cleanup only on activation), so required assets are
  never invalidated under an older client by design.

## 11. Measurements

- Membership requests: routine focus now issues **0** (was 1 per focus);
  token rotation issues **0** (was 1 per rotation); E2E-asserted.
- Entry JS 612,056 B raw / 187,763 B gzip (11.7: 606,515 / 185,761 — the new
  screens/classifier cost ~5 KB raw). The <500 KB entry budget belongs to
  11.15 per the corrected roadmap and was not chased here.
- Precache 57 entries / 2,045 KiB raw (build-validated).

## 12. Regression inventory

Vitest 303 passed (auth lifecycle +5 provider tests, fence 4, errors 5,
auth-ui 2, plus routing updates), Playwright 34 passed (7 new auth-resilience
tests; 3 existing expectations updated for the denied-screen, expired-401,
and recovery-landing behaviors), lint 15 warnings = baseline, arch OK
(206 files), typecheck clean, production build + precache validation green.
pgTAP/concurrency untouched (no backend diff).

## 13. Remaining limitations

- Cross-tab fence relies on `storage` events for the default Supabase token
  key containing `auth-token`; a custom storage key would need the same
  substring. SDK-native sync remains as a second signal where present.
- Session-expiry draft loss is communicated, not recovered (see §9).
- Access-request abuse decision awaits the operator (§6); nothing was
  silently hardened.
- PostgREST `Cache-Control` remains a hosting decision (§10).
- Real-device PWA/auth verification (installed resume, password managers,
  virtual keyboards) remains for the 11.16 device pass; mobile sign-in was
  verified in a 390px emulated viewport.

## 14. Commits & CI

Commits: `d781a28` (state machine + classifier), `b3eeabc` (surfaces,
guards, explained failures), `36dc467` (report/evidence/roadmap), plus this
SHA-recording doc commit. Remote CI on PR #9 at `36dc467`: all three jobs
green (Frontend; Supabase Migrations/pgTAP/Concurrency/Type Drift/Playwright
E2E; Edge Functions & Deno).
