# Phase 11.7 — Offline, Network Resilience and Server-State Engineering

Branch: `codex/phase-11-product-experience` (PR #9). One new runtime
dependency: `@tanstack/react-query` (in-memory only). No backend changes, no
Edge Functions, no polling added, no persistent clinical caching of any kind.

## 1. Server-state architecture audit (before migration)

Every frontend server-state interaction was inventoried first. Findings:

| Area | Pre-11.7 pattern | Problem |
| --- | --- | --- |
| Dashboard | `useState` + `useEffect` load, manual `loading/error`, setTimeout(0) | no dedupe, no cancellation, full skeleton on retry |
| Calendar | request-id ref guard + separate mini-month effect with its own guard | guards re-implemented per page; 2 appointment requests per visit unconditionally |
| Patients list | request-id ref, manual debounce state | stale guard by hand |
| Patient record | `requestRef` generation + `active` flags in one composite hook | three fetches coupled; refresh clobber risk managed by convention |
| Command palette / appointment dialog search | request-id + active flags + keyed-by-query state | same guard, fourth copy |
| Team | AbortController lifetime + generation ref + lazy state union | fourth/fifth guard variant |
| Settings | AbortController + request-id ref | sixth variant |
| Profile | plain effect load, no guard at all | late responses could seed fields after unmount |
| Signed file URL | active-flag effect | seventh variant |
| Connectivity | `useNetworkStatus` listening to online/offline only, used by the patient form | `navigator.onLine` treated as truth; no backend evidence |
| Update safety | `body[data-clinical-dirty]` set by one form | every other critical operation invisible to the prompt |

30 `useEffect`-driven data paths across features; six distinct stale-response
guard implementations; zero request deduplication; every SPA remount
refetched unconditionally.

## 2. Adoption decisions

TanStack Query adopted as the canonical server-state layer for all reads
listed in §4. Feature API modules remain the only data-access boundary —
query functions call them; no component touches the Supabase client.
Authentication authority stays in `AuthProvider`; form state stays in forms;
local UI state stays local. Superseded custom code removed in the same
commits (request-id guards, generation refs, lifetime AbortControllers in
Team/Settings, the palette/dialog search effects, the effect-based signed
URL hook, the standalone network listener). Deliberately NOT migrated:
OP-number availability (imperative blur check returning a value to the form
validator — a query would fight the form lifecycle), treatment drafts (local
draft state saved through the patient RPC), and the patient save flow itself
(RPC outcome-union handling already reconciles; now wrapped for critical-op
registration and uncertain-outcome messaging).

## 3. Query-key specification

Feature-owned factories in each feature's `api/query-keys.ts`, every key
prefixed `[family, clinicId, userId, role, …]` via
`src/shared/lib/query-identity.ts`:

- dashboard: `snapshot(includeAccessRequests)` — role-derived flag in key
- appointments: `range(from,to)`, `monthDates(from,to)`
- patients: `list(query,limit)`, `record(patientId)`, `search(query,limit)`
- visits: `patient(patientId)` · patient-files: `patient(patientId)`,
  `signedUrl(storagePath)` · treatments: `patient(patientId)`, `sessions(patientId)`
- team: `directory` · profile: `me` · settings: `googleCalendar(userId)` ·
  diagnostics: `operational` (key defined; no UI consumer yet)

Cross-feature imports go through the owning feature's `index.ts`
(arch-check enforced, 198 files OK).

## 4. Resource-specific cache policies

Global defaults (`createAppQueryClient`): retry ≤2 for retryable errors only
(never 400/401/403/404/409/422), exponential 200ms-base backoff with jitter
honoring `Retry-After` (capped 30s), `refetchOnWindowFocus: false`,
`refetchOnReconnect: true` (stale-only), mutations `retry: 0`.

| Family | staleTime | gcTime | Focus | Reconnect | Notes |
| --- | --- | --- | --- | --- | --- |
| Dashboard snapshot | 30s | 5m | off | stale-only | operational data |
| Appointments range/month | 30s | 5m | off | stale-only | `placeholderData` keeps prior range visible |
| Patients list/search | 60s | 5m | off | stale-only | placeholder keeps prior results while typing queries settle |
| Patient record/visits | 60s | 5m | off | yes | form state never written by query layer |
| Patient files | 30s | 5m | off | stale-only | signed URLs 240s stale (300s server expiry) |
| Team directory | 30s | 5m | off | stale-only | enabled only with `team.view` |
| Profile / Calendar connection | 5m | 10m | off | stale-only | stable reference data |
| Diagnostics | 60s | 5m | off | stale-only | defined, unused by UI yet |

No polling anywhere. Cancellation: TanStack aborts superseded queries
(modelled) and the auth fence cancels everything on identity change (§5).

## 5. Cache privacy verification

- Cache is in-memory only: no persister, no hydration, no IndexedDB, no
  localStorage clinical data added (grep-verified); SW runtime caching still
  zero routes (11.6) and precache validated at build (§8).
- `AuthCacheFence` (`src/app/QueryProvider.tsx`): on any identity change
  (user/clinic/role, sign-out, session invalidation) it cancels all queries
  and clears the cache; keys embed identity as a second fence, so a late
  response cannot repopulate another account's cache.
- E2E: account-switch test signs staff in, loads patients, signs out,
  signs in as admin, asserts admin identity and absence of staff identity;
  401 test asserts fail-closed blocked screen with zero dashboard content.
- Existing 11.6 E2E still assert Cache Storage contains only static assets.

## 6. Mutation safety matrix

Lifecycle: idle → pending → confirmed / rejected / uncertain → reconciliation
(`src/shared/lib/mutation-safety.ts`, unit-tested). Classification:
definitive status (400/401/403/404/409/422) = rejected (safe to surface);
browser-offline dispatch = not-transmitted; online network failure =
**uncertain** (may have committed). Uncertain outcomes reconcile against
authoritative state via the existing durable operation IDs (patient save
digest/operationId, file operationId, revision checks) — never blind retry,
never automatic replay, query mutations globally `retry: 0`.

Adopted registrations (critical-operation registry, §7): patient save +
uncertain-save hold, archive/restore, appointment save/status, file
upload/delete, team admin actions, Google connect/disconnect, profile/
avatar saves. Patient-form catch path now distinguishes uncertain saves
("may or may not have been saved… reload the record to check") from plain
failures.

## 7. Connectivity model, offline editing, reconnection

`src/shared/lib/connectivity.ts`: states online / reconnecting / degraded /
backend-unavailable / offline / auth-expired, driven by browser events AND
real request outcomes reported from the query/mutation caches. No polling,
no health-check endpoint. One inline banner (`ConnectivityBanner` in the
shell) for persistent states only — no per-request toast storms; feature
errors keep their own inline retry.

Offline editing: the patient form keeps values in memory (unchanged),
save is gated on the connectivity model with an explicit "not saved yet"
message, unsaved-work route/unload guards (11.4) unchanged, and unsaved
state registers as a critical operation. Nothing is persisted; the UI never
claims edits survive browser termination.

Reconnection/resume: `refetchOnReconnect` (stale-only) revalidates visible
queries through dedupe — no whole-app refetch, no focus storms (focus
refetch off globally). Measured in §10.

## 8. PWA gap closure (from 11.6)

- **Critical-operation registry** (`src/shared/lib/critical-operations.ts`)
  replaces `body[data-clinical-dirty]` (attribute and MutationObserver
  deleted). Kinds: unsaved-form, patient-save, appointment-save/status,
  clinical-file-upload, admin-operation, uncertain-mutation, profile-save.
  Cross-tab coordination via BroadcastChannel heartbeats carrying counts
  only (no payloads). Readiness protocol: snapshot known peers, request
  reports, **silent known peer = not safe**; peers expire after 6s silence.
  Reload click re-checks readiness before SKIP_WAITING.
- **Navigation fallback allowlist**: only router-owned paths
  (`/`, `/patients…`, `/calendar`, `/profile`, `/team`, `/settings`,
  `/create-account`) plus the API denylist.
- **Build-time precache validation** (`scripts/validate-precache.mjs`, wired
  into `npm run build`): every entry exists on disk, forbidden API/token
  patterns rejected, manifest icons resolve, ≤3 MiB raw budget enforced.
- **Precaching economics measured**: entry JS 606,515 B raw, CSS 112,806 B,
  32 lazy chunks 592,296 B, fonts 118,800 B, favicons now 553,728 B after
  lossless PNG recompression (was 780,003 B), brand assets 100,100 B.
  Total 56 entries / 2,089,888 B raw / 1,156,428 B gzip one-time. Lazy
  chunks are retained deliberately: dropping them breaks offline deep-link
  navigation to lazy routes (the shell would load but the route chunk would
  404 offline). Incremental updates only re-download changed hashed files.
- **HTTP caching inspected separately**: vite preview serves `sw.js` and
  `index.html` with `Cache-Control: no-cache`. Local PostgREST responses
  carry no `Cache-Control` header; authenticated responses are not stored by
  shared caches, and our SW never caches them regardless. Explicit
  API cache headers remain a hosting-layer decision (noted, not silently
  changed).

## 9. Clinical file resilience + the carried E2E flake

Lifecycle re-reviewed (reserve → upload → staged → finalized, operationId
idempotency, `already-exists` tolerance, missing-object rollback to reserved).
Framework deltas: upload worker now performs bounded **same-operation**
retries (≤3 attempts resuming from the last committed phase with the same
operationId/fileId) for transient network/object-missing failures only —
plausibly the mechanism behind the one-off 11.3 E2E flake (a transient
reserve/upload failure under load surfaced as a hard failure with no
in-call recovery). The file E2E now passes 4/4 dedicated runs plus the full
suite; no timeout masking added. E2E fault test proves interrupted upload →
visible failure → staged file retained → explicit retry finalizes.

## 10. Before/after network measurements (local stack, headless Chromium)

Full-page-load probe (identical script before/after): 17 API requests both
ways — expected: in-memory caching cannot survive a document reload, and
auth re-resolution per load is unchanged by design in this phase.

SPA navigation probe (after; before-values derived from the audited code —
every mount fetched unconditionally):

| Step | Before (derived) | After (measured) |
| --- | --- | --- |
| → Patients (1st) | 1 | 1 |
| → Overview | 1 | 0 (30s stale cache) |
| → Patients (repeat) | 1 | 0 |
| → Calendar | 2 | 2 |
| → Patients (repeat) | 1 | 0 |
| focus event | 0–1 (auth refetch observed) | 0 data requests |

Raw probe outputs: `docs/phase-11/network-baseline-11.7.txt`,
`network-after-11.7.txt`, `network-spa-after-11.7.txt`.

Bundle: entry JS 606,515 B raw / 185,761 B gzip (11.6: 565,360 / 175,000 —
TanStack Query costs ≈+41 KB raw); precache 2,089,888 B raw / 1,156,428 B
gzip (11.6: 2,277,415 / ≈1,372,000 — icon recompression). Entry <500 KB
remains 11.10 work (code-splitting), not claimed here. Removed custom
infrastructure: 6 stale-guard implementations, 2 lifetime AbortController
systems, per-page debounce/request plumbing in 4 components, the standalone
network listener, and the DOM-attribute update gate; diff is net-negative
in the migrated pages (733 insertions incl. new infra/tests/scripts vs
584 deletions across 33 files).

## 11. Fault-injection results

Unit (15 new tests): retry classifier/backoff incl. Retry-After; mutation
classification + reconciliation; connectivity transitions; critical-op
registry incl. fake-BroadcastChannel busy/silent peer readiness; file
upload same-operationId transient retry.

E2E (`tests/e2e/network-resilience.spec.ts`, 6 tests, real local backend):
backend unavailable → inline error + degraded banner → manual retry
recovers; slow (2.5s) dashboard → loading state → resolves; 401 on access
resolution → fail-closed blocked screen, no workspace content; account
switch → no cached identity leak; storage abort → upload failure visible,
staged file retained, retry finalizes (server row asserted); offline
deep-link launch → shell + sign-in from precache. Retained: 11.6
server-kill probe evidence and route-abort PWA suite (CDP setOffline still
breaks SW navigations in this Chromium — documented in pwa.spec.ts).

## 12. Remaining limitations

- Real-device network transitions (Wi-Fi↔cellular, doze, OS eviction,
  iOS PWA suspension) remain emulation-only until 11.11 device pass.
- Supabase query functions don't accept AbortSignal end-to-end; TanStack
  cancellation + cache-clear fencing prevents stale repopulation, but the
  HTTP request itself may complete in flight (result discarded).
- Cross-tab readiness covers tabs sharing an origin/BroadcastChannel;
  separate browsers/profiles are independent clients by definition.
- PostgREST responses lack explicit Cache-Control (hosting decision).
- Diagnostics query key defined but no diagnostics UI consumes it yet.
- Entry bundle grew with TanStack Query; <500 KB raw entry is 11.10 scope.

## 13. Verification

Vitest 285 passed (270 + 15 new), Playwright 27 passed (21 + 6 new),
lint 14 warnings (baseline 15, none new), arch OK (198 files), typecheck
clean, production build passes precache validation (56 entries,
2041 KiB). pgTAP/concurrency unchanged (no backend diff). Commits:
`7375f7a` (infrastructure), `c5b270a` (feature migration), `924ae65`
(PWA/file hardening + evidence), `e30fcb8` (CI timing hardening of the
retry integration test). Remote CI on PR #9: all three jobs green
(Frontend Lint/Typecheck/Build/Tests; Supabase Migrations, pgTAP,
Concurrency, Type Drift & Playwright E2E; Edge Functions & Deno).
