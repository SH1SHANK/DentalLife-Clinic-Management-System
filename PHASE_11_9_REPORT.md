# Phase 11.9 — Clinical Workflow Optimization, Optimistic UI and Interaction Efficiency

Branch: `codex/phase-11-product-experience` (PR #9). Includes the mandatory
dependency-modernization audit (`DEPENDENCY_MODERNIZATION_AUDIT.md`).

## 1. Workflow audit (measured before, browser-driven against the local backend)

Probe: headless Chromium performing the real flows (login → palette →
record; registration form; calendar booking; profile save), counting
actions, navigation steps, and `/rest/v1/` requests (`docs/phase-11/workflow-{before,after}-11.9.txt`).

| Workflow | Before (measured/code-derived) | Finding |
| --- | --- | --- |
| Find patient (palette) | 3 actions, 5 requests, ~2.9s scripted | Already keyboard-first (Ctrl/Cmd+K, arrows, Enter); requests = search RPC + patients fallback + record's visits/files |
| Register patient | 5 actions, 7 requests | 3 required fields (name, OP, phone); full-page sections → long scroll; no duplicate-name guidance exists in contracts |
| Update patient | form + Save; post-save record cache left stale-revision | revision patched locally only |
| Book appointment (calendar) | 9 actions in probe script | **Defect found:** combobox `value={p.id}` made cmdk filter by UUID — typed search always showed "No patient found" (evidence captured in-dialog); users were forced to pick from the unfiltered recent list |
| Book from patient context | **Did not exist** — record → Calendar → New appointment → search patient (≥5 extra actions) | Missing direct path |
| Reschedule / cancel / complete | details dialog → Edit (dialog) / Mark completed / Cancel (confirm) | Status transitions only legal from `scheduled` server-side (atomic guard) |
| Today's schedule | dashboard snapshot, 0 repeat requests (11.7 cache) | none |
| Record clinical info / treatments | treatment draft inside patient save transaction | single authoritative write (by design) |
| Visits history | record queries (visits 60s stale) | chronological list; amendment flow separate |
| Upload files | select → staged (local) → save triggers reserve/upload/stage/finalize with real progress | interruption recovery via retained staging + 11.8 same-op retries |
| Preview files | lightbox for images; signed-URL new tab for PDFs | signed URL policy 240s < 300s expiry |
| Approve access / manage staff | Team pending-first (11.4), confirm dialogs, directory refetch after mutation | authoritative-only by design |
| Profile update | save → full profile refetch | no optimistic feedback |
| Google Calendar | Settings status query (11.7), connect/disconnect mutations | disconnect confirmed; connect is a redirect |

## 2. Simplifications implemented

- **Typed patient search in the appointment dialog works** (cmdk `value` now
  carries name/OP/phone/email, matching the palette). This was the single
  largest booking friction: search-by-name was silently impossible.
- **Book appointment from the patient record** (header action on existing,
  non-archived patients) opens the dialog with identity prefilled — removes
  the Calendar detour and patient re-search (≥4 actions and 1 search round-
  trip; E2E-verified prefill).
- **Patients search context persists in `?q=`** — navigating into a record
  and back restores query and results (E2E-verified), instead of resetting
  to the unfiltered list.
- Appointment status changes render **immediately** (optimistic patch) with
  snapshot rollback; authoritative success no longer triggers a
  range+month refetch (server guard makes the transition atomic).
- Patient archive/restore render immediately with rollback; archive success
  carries a **genuine Undo** (revision-checked restore RPC, 10s window).
- Profile edits patch the cache immediately with rollback on failure.
- Successful patient save patches the record cache revision (no refetch
  needed for correctness of subsequent saves).
- Removed the unused Phase 11.3 optimistic reducer/hook (zero production
  consumers) — one mutation lifecycle (`mutation-safety` + TanStack cache
  patching) instead of two competing abstractions.

Deliberately unchanged: registration field set (OP immutability and
transactional save are contractual; no invented clinical defaults, no
auto-generated OP numbers), treatment drafting inside the patient
transaction, and all confirmation friction on irreversible/security actions.

## 3. Optimistic UI safety matrix

| Operation | Class | Rationale / behavior |
| --- | --- | --- |
| Local UI (sidebar, views, filters, form edits) | Local & reversible | Immediate (existing) |
| Staged-file removal | Local reversible + Undo | Existing; restores staged item |
| Appointment status (complete/no-show/cancel from scheduled) | **Optimistic with rollback** | Server guard `status='scheduled'` makes it check-and-set atomic; snapshot rollback on reject/stale; network failure rolls back **and** reconciles via refetch (write may have landed) |
| Patient archive / restore | **Optimistic with rollback + Undo** | Revision-checked RPC; Undo performs a real restore with the post-archive revision |
| Profile name/phone/designation | **Optimistic with rollback** | Non-clinical, reversible; authoritative re-read on success |
| Appointment create/edit (dialog) | Provisional pending | Dialog blocks with saving state; overlap/exclusion is server-authoritative, row appears only on confirmation via targeted invalidation |
| File upload batch | Provisional pending | Staged ≠ finalized; per-file real progress; finalization only on RPC success (existing lifecycle) |
| Patient registration / record save | Authoritative | Transactional RPC + revision checks; success shown only on confirmation; uncertain outcomes reconcile via operationId/digest (11.7) |
| Visit finalize/amend, treatment recording | Authoritative | No optimistic finalization (existing immutability) |
| Team approve/reject/role/status, invites | Authoritative | Access/privilege never shown granted pre-confirmation (existing) |
| Delete patient file | Authoritative (request) | Row drops only after deletion-request RPC ok (existing) |
| Google connect/disconnect | Authoritative | Redirect/confirmed flows (existing) |

No cosmetic Undo: appointment status transitions are **not** offered Undo
because the server contract only transitions *from* `scheduled` — a revert
would be fake. Archive Undo is genuine (restore RPC exists and is used).

## 4. Mutation lifecycle & cache policies

One lifecycle now: TanStack mutations are not auto-retried; optimistic paths
snapshot affected cache entries, patch, and either keep the patch on atomic
confirmation (status transition), replace authoritatively (profile reload,
record revision patch), or roll back + reconcile (network/uncertain).
Invalidation stays targeted (family keys with identity); ordinary mutations
no longer refetch whole features (status success: 0 follow-up requests,
E2E-asserted; patient save: revision patched in cache instead of refetch).
Duplicate submissions remain guarded at every surface (ref guards + disabled
pending states); concurrent status changes are serialized by the existing
in-flight ref.

## 5. Clinical integrity verification

- Registration/record/appointment/file success states still require server
  confirmation (RPC outcome unions unchanged); optimistic patches never
  write revision or clinical content — status and archive flags only, both
  rolled back on any non-ok outcome.
- `pnpm`-level guarantees unchanged: revision checks, three-way conflict
  resolution, scheduling exclusion (`23P01` + overlap pre-check), file
  lifecycle idempotency, finalized-visit immutability.
- Regression suites: full Vitest + Playwright green locally before push
  (counts in §8), pgTAP untouched (no backend diff).

## 6. Concurrency & fault-injection results

New E2E (`tests/e2e/workflow-optimistic.spec.ts`, real backend):
status PATCH aborted → optimistic patch rolls back, details stay usable,
error surfaced; retry succeeds with **zero** follow-up appointment GETs;
archive → Undo → server row verified `archived_at: null`; book-from-record
prefill; search-context restoration; profile PATCH abort → error + rollback
path. Carried coverage: rapid-submit guards (patient form/dialog), out-of-
order search responses (palette/record tests), uncertain-save reconciliation
(11.7 unit + form flows), interrupted uploads + partial batches (11.7/11.8),
session loss mid-edit (11.8), account switching mid-queries (11.7 fence
tests), updates during critical ops (registry tests 11.7/11.8).

## 7. Outstanding privacy/security (§15 close-out)

- **Authorization freshness:** worst-case client exposure after revocation =
  until the next focus/resume re-verification (now ≤60s-stale window,
  tightened from 5 min in 11.9) or the next identity-affecting event; RLS
  denies new reads immediately, and the identity fence clears rendered/
  cached state once re-resolution lands. Already-rendered data in a
  never-refocused tab remains visible until one of those events — inherent
  to any client cache; documented, with the 60s bound plus focus/visibility
  triggers.
- **Signed URLs:** 240s stale policy vs 300s expiry; cleared by the identity
  fence on any authorization change (11.7/11.8 machinery, re-verified).
- **HTTP cache:** static hosts serve `no-cache` for `sw.js`/`index.html`;
  authorized PostgREST responses carry no `Cache-Control` locally and are
  not stored by shared caches; our SW never caches API traffic. Explicit
  API cache headers remain a hosting-layer operator decision (unchanged).
- **PWA updates:** readiness protocol verified for busy, silent, and
  abandoned clients (unit tests); old clients retain their versioned
  precache until new-worker activation.
- **Access-request retention:** decision package updated to the proposed
  **30-day terminal retention + aggregate monitoring** policy
  (`docs/ACCESS_REQUEST_DECISION.md`); still pending operator approval —
  nothing implemented, no CAPTCHA.

## 8. Measurements & regression inventory

Same probe script before/after (scripted waits dominate absolute ms; action
and request counts are the comparable signal):

| Workflow | Before | After |
| --- | --- | --- |
| Palette find patient | 3 actions, 5 req | 3 actions, 5 req (unchanged; already optimal path) |
| Register patient | 5 actions, 7 req | 5 actions, 7 req (fields/contract unchanged by design) |
| Book from calendar | 9 actions, 10 req; typed search **broken** | 9 actions, 7 req; typed search works |
| Book from patient record | ≥5 extra actions + search | 1 click to prefilled dialog |
| Profile save | 3 actions, 7 req | 3 actions, 7 req + instant optimistic title/feedback |
| Appointment complete | confirm + 2 refetches | instant patch, 0 refetches on success |

Bundle: entry 614,205 B raw / 188,378 B gzip (11.8: 612,056 / 187,763;
Δ +2,149/+615 from p-limit + react-error-boundary). Precache 58 entries /
2,051 KiB. Screenshots: `docs/phase-11/workflow-after-*.png`.
Dependency modernization: see `DEPENDENCY_MODERNIZATION_AUDIT.md`
(adopted: p-limit, react-error-boundary; removed: custom optimistic
foundation, hand worker-pool, class boundary).

Vitest 303+ passed, Playwright 39 passed locally (34 + 5 new; one new
appointment test uses a dedicated API-created appointment for determinism),
lint at baseline, arch OK, precache validation green. Remote CI recorded on
PR #9 after push.
