# Phase 11.3 — Motion, Haptics and Feedback Report

Base: PR #9 branch (`codex/phase-11-product-experience`), continuing from
11.2 (`9b4f00a` + review fixes `b88a20d`). No new dependencies. Evidence:
`docs/phase-11/recordings/` (two interaction videos + `metrics-11-3.json`),
showcase at `/_showcase` (dev only).

## 1. Motion token specification

Central tokens in `src/shared/styles/index.css` (`:root`), consumed via
arbitrary-value utilities:

| Token | Value | Use |
| --- | --- | --- |
| `--motion-instant` | 60ms | acknowledgment, table/command hover |
| `--motion-press` | 100ms | button press, checkbox/radio indicator, calendar day press |
| `--motion-hover` | 120ms | input/select focus-ring transitions, row hover |
| `--motion-menu` / `--motion-menu-exit` | 160ms / 80ms | popover, menu, select contents |
| `--motion-dialog` / `--motion-dialog-exit` | 220ms / 110ms | dialogs, confirm dialog, drawer, sidebar width |
| `--motion-route` | 160ms | route fade on shell content |
| `--ease-out` | `cubic-bezier(0.16,1,0.3,1)` | entrances |
| `--ease-standard` | `cubic-bezier(0.25,1,0.5,1)` | state changes |
| `--ease-exit` | `cubic-bezier(0.4,0,1,1)` | exits (always faster than entrances) |

Reduced motion: keyframe animations instant (0.01ms), transitions capped at
60ms so color/opacity feedback stays legible (refines the previous blanket
flattening; spatial press scales carry `motion-reduce:` overrides).

## 2. Interaction inventory (purpose · duration · easing · interruption · reduced-motion)

| Interaction | Purpose | Duration/easing | Interruption | Reduced-motion |
| --- | --- | --- | --- | --- |
| Button press | acknowledgment | 100ms ease-out, scale .985 | CSS transition reverses mid-flight | scale removed (`motion-reduce:`), 60ms color |
| Input/select focus | state | 120ms standard | n/a (state) | 60ms |
| Checkbox/radio indicator | selection confirmation | 100ms zoom-in ease-out | mount-only animation | instant |
| Toggle-group selection | selection | color 120ms | reversible | 60ms |
| Menu/popover/select open | continuity + origin | 160ms ease-out, origin-aware slide+zoom (Radix transform-origin) | Radix state reversal; exit 80ms ease-exit | instant mount, 60ms fade |
| Dialog/confirm/drawer | spatial commitment | 220ms ease-out, zoom/slide-in | Escape/overlay closes mid-enter cleanly (verified rapid reopen) | instant |
| Sidebar collapse | layout continuity | width 220ms ease-out | drag/resize unaffected | `motion-reduce:transition-none` |
| Mobile drawer | navigation | 220ms slide ease-out | Escape/backdrop | instant |
| Route change | continuity | 160ms fade only (opacity) | navigation is immediate; fade never gates content | instant (motion-safe only) |
| Calendar day select | selection | 100ms press scale .95 + haptic | click sets state synchronously | scale removed |
| Table row hover | scan aid | 60ms color | n/a | 60ms |
| Command palette items | selection | 60ms color | keyboard highlight instant | 60ms |
| Loading fallbacks | pending | spinner after 150ms delay (`useDelayedFlag`) | n/a | spinner static-ish (animation capped) |
| Toasts | outcome | Sonner native; success 4s / warning 6s / error persistent | dismiss anytime; dedupe updates in place | Sonner respects global guard |
| Upload progress | actual progress | scaleX 200ms ease-out | value-driven | 60ms |

Not animated, deliberately: text content, numbers, clinical values,
frequently repeated grid interactions beyond press acknowledgment,
scroll positions.

## 3. Haptic compatibility matrix

Utility: `src/shared/lib/haptics.ts` — kinds `selection` (8ms), `confirm`
(14ms), `warning` (20ms), `error` ([28,45,28] pattern), global 60ms rate
limit, localStorage preference `dentallife.haptics-enabled` (Profile →
Interaction Feedback card; defaults on where supported).

| Platform | Vibration API | Behavior |
| --- | --- | --- |
| Android Chrome | yes | pulses fire (rate-limited) |
| iOS Safari | no | silent no-op; visual feedback unchanged |
| Desktop Chrome/Firefox | no (desktop) | no-op |
| In-app webviews | varies | capability-checked at runtime |

Wired call sites (restrained): toast success/error/warning, calendar day
selection, calendar view toggle. Never on typing, navigation, or passive
scroll. No delivery is claimed where unsupported (`hapticsSupported()`).

## 4. Feedback and toast contracts

Lifecycle standardized: **Idle → Pending → Confirmed / Failed / Uncertain**
(`src/shared/lib/optimistic.ts`, see §5). Controls acknowledge within
100ms: `Button loading` prop (spinner + `aria-busy` + disabled) adopted by
all auth submit buttons; duplicate submission prevented by disabled +
RHF `isSubmitting`. Delayed spinners (150ms) prevent skeleton flash on
fast loads (`FullPageLoading`, `PageLoading`).

Toasts (`src/shared/lib/toast.ts` + Toaster config): semantic durations
(success 4s, warning 6s, error persistent-until-dismissed with recovery
action), dedupe of identical kind+message within 4s (updates + extends
instead of stacking), explicit `id` operation updates, `visibleToasts=3`,
close buttons (keyboard-dismissible), mobile offset above sticky bars
retained, lazy-mount replay preserved (10.2 test). No clinical data,
credentials, or raw backend errors in toast copy (call sites pass curated
messages; errors keep inline field feedback primary).

## 5. Optimistic interaction safety rules

`mutationReducer` + `useOptimisticMutation` encode the matrix:
**optimistic** (immediate local presentation; idempotent + reversible only),
**provisional** (pending shown, success only on confirmation — the default),
**authoritative** (no optimistic presentation: authorization, clinical
finalization/amendment, deletions, file lifecycle). Fetch-level failures
after submission land in **uncertain** and must reconcile (re-read, or retry
with the same operation id) — never blind-retry, never claim success.
Duplicate `start` while pending is ignored. Workflow adoption happens in
11.9 against this foundation; no speculative clinical success states were
introduced in 11.3. Reducer transitions are unit-tested (5 cases).

## 6. Showcase reliability + carried corrections

- Remaining lint warning resolved: showcase route moved to
  `src/app/showcase/showcase-route.ts` (`.ts`, `createElement`) and the
  delayed-loading hook moved to `shared/lib/useDelayedFlag.ts`; lint is
  back to the exact 15-warning pre-11.2 baseline (router retains only its
  single pre-existing fast-refresh warning).
- Production boundary verified by construction *and* output: `DEV`-gated
  route + `@vite-ignore` runtime import → `npm run build` emits **no**
  ShowcasePage chunk and no `/_showcase` string in entry assets, while
  `npm run dev` serves the showcase normally (recordings captured from it).

## 7. Performance measurements (local, dev server + headless Chromium)

From `docs/phase-11/recordings/metrics-11-3.json` (one full-suite e2e run
flaked once on patient-file tests and passed 18/18 on re-run; unrelated
timing sensitivity under load):

| Metric | Value |
| --- | --- |
| Dialog open latency (click → dialog mounted) | 89 ms |
| Frames during dialog (700 ms sample) | 43 frames, 0 long (>32 ms), max delta 17 ms |
| Frames during calendar route | 44 frames, 0 long, max delta 17 ms |
| Route transitions (layout-shift sum, long tasks) | recorded in metrics; CLS contribution of route fade = 0 (opacity only) |
| Sign-in → dashboard (local, warm) | 2,550 ms incl. auth round-trips |
| Rapid dialog reopen after Escape | OK (interruptible, focus restored) |
| Bundle | entry 565.36 kB raw / 175.00 kB gzip (11.2: 564.15/174.31 — +1.2 kB for motion/haptics/toast code; **no new dependencies**) |

Recordings: `11-3-showcase-dialog-popover.webm` (dialog/popover entrances,
exits), `11-3-app-routes.webm` (sign-in, route fades, calendar). These are
browser-emulation captures on desktop Chromium, not frame-perfect device
evidence; 11.10 owns throttled/mobile measurement.

## 8. Accessibility evidence

- Reduced motion: guard refined (spatial/keyframe off, 60ms state fades
  kept); showcase captured under `prefers-reduced-motion: reduce`
  (`11-2-showcase-mobile-reduced.png` from 11.2 still representative —
  guard semantics updated in 11.3, visual delta nil at screenshot level).
- Keyboard: calendar grid arrows/Home/End/PageUp/PageDown (11.2, tested);
  dialog Escape + focus remains Radix-managed; toasts dismissible by
  keyboard (close buttons); rapid open/close verified.
- Screen readers: progressbar semantics (Progress), `aria-busy` on loading
  buttons, toast live regions (Sonner), reserved error text linked via
  `aria-describedby` (unchanged wire-up).

## 9. Regression inventory

Vitest **261** (248 + haptics 4 + toast 4 + optimistic 5), Playwright
**18**, pgTAP/concurrency counts unchanged from 11.2 (no backend changes).
Lint: 15 warnings — exactly the pre-11.2 baseline. Arch: OK.

## 10. Carry-forward (recorded, not in 11.3 scope)

Unify plum/blue/magenta (11.1+11.4/11.5 visual work), desktop shell/sidebar
redesign, dashboard hierarchy, patient tables/forms modernization, calendar
readability, authentication composition, settings/team IA — per the 11.0
review §9. Motion built here is the substrate; it does not substitute for
those layout changes.
