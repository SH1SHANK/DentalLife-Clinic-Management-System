# Phase 11.5 — Mobile and Tablet Experience Report

Branch: `codex/phase-11-product-experience` (PR #9). Evidence:
`docs/phase-11/screenshots/11-5-*` at 320×568, 360×800, 390×844, 430×932,
768×1024, 834×1194, 1194×834 (tablet landscape), 844×390 (mobile
landscape); workflow json in `docs/phase-11/recordings/`.
All verification is **browser emulation** (Playwright Chromium viewports,
touch where noted) — no real-device claims are made.

## Design decisions

- **Bottom navigation** (Overview / Patients / Calendar / More) below the
  docked-sidebar container breakpoint, replacing the hamburger drawer as the
  mobile navigation surface (drawer trigger hidden there — no duplicate
  navigation). 56px+safe-area height, active pill + `aria-current="page"`,
  haptic selection on tap, capability-gated More sheet (Profile always;
  Team & Access / Settings per existing capabilities; Sign out). Hidden on
  patient-record form routes so it never competes with the sticky save bar.
  Scroll content reserves space via `shell.css` media rule (scoped to
  `.app-shell` so portaled menus don't inherit it).
- **Dialogs become bottom sheets on mobile** via a `mobileSheet` prop on
  DialogContent (bottom-anchored, rounded top, 88dvh cap, safe-area padding,
  slide-up entrance, exit slide-down): appointment create/details, invite
  staff, file preview, command palette, user details, More sheet. Confirm
  dialogs sheet-anchor on mobile through their grid wrapper. Focus trap and
  Escape behavior remain Radix-managed; no swipe dismissal (no gesture
  framework; Escape/backdrop/close button are the reliable paths, and no
  gesture can silently discard work).
- **Dashboard:** compact stacked schedule rows below md (time block,
  name+reason, status chip always visible — the 360px STATUS clip from
  11.0/11.4 is resolved), desktop table untouched.
- **Patients:** mobile cards gain semibold names, `data-patient-link`
  anchors and chevrons; phone number yields below 400px to protect name
  legibility. Search keeps the bounded RPC contract and cancellation.
- **Patient forms:** focused fields get `scroll-margin-top: 7rem` so the
  virtual keyboard + sticky section nav never hide the active field/error;
  phone/age inputs already carried correct `inputMode`s (verified);
  sticky save bar already keyboard-aware (`useKeyboardOffset`).
- **Calendar:** compact default is the day view (existing behavior kept),
  now-line and status-accented events retained; dialogs sheet on mobile.
  No swipe navigation (scroll/gesture conflicts), date arrows + Today +
  mini-calendar toggle remain the predictors.
- **Team:** directory becomes stacked readable rows with full break-all
  emails, role/status badges, and the same capability-gated actions;
  pending queue already leads (11.4).
- **Auth (mobile foundation; full redesign is 11.8):** 44px password
  visibility toggles with matching input padding, 44px Request-access
  target, reserved error space (11.2) prevents validation shift; inputs
  are ≥16px on mobile (no iOS zoom); brand panel already hidden <lg.
- **Viewport/safe-area:** `viewport-fit=cover` added; sticky footers use
  `env(safe-area-inset-bottom)`; `100dvh` shell height retained (no fixed
  100vh); no SW/clinical caching introduced (11.6/11.7 own that).

## Touch-target audit

Coarse-pointer ≥44px verified in the showcase (11.2) and applied to:
buttons (min-h), inputs/selects (h-11), dialog close, command items,
toggles, calendar day cells (32px visual in mini-calendar — grid density
exception, each cell ≥32px with row height 44px via py-2 rows... see
note), bottom-nav items (min-h-14), More-sheet rows (min-h-12), password
toggles (size-11), patient mobile cards (py-3 ≈ 56px rows).
Known exception: mini-calendar day cells are 32px circles inside 44px-tall
rows — acceptable secondary control, full-size day view is primary on mobile.

## Workflow measurements (390×844 touch emulation, local stack)

Baseline (`workflow-baseline-11-5.json`, pre-11.5 code) vs after
(`workflow-after-11-5.json`): find-patient 3 steps (drawer→Patients→search)
→ 2 steps (bottom-nav Patients→search); book appointment 3 steps
(drawer→Calendar→New) → 2 steps (Calendar→New); review schedule 0 steps
(already on Overview) with STATUS visible without horizontal scroll (was
clipped at 360px). Horizontal overflow measured **false** on dashboard,
patients, patient record, and calendar at 390×844 after the change. Times
include fixed harness settle waits; step counts are the meaningful delta.

## Accessibility and reliability checks

- Keyboard: bottom nav is link/button semantics with visible focus rings;
  More sheet focus-trapped by Radix; calendar grid keys retained.
- Reduced motion: sheet/route animations collapse under the global guard.
- Rapid taps: Button `loading` + form guards prevent double submission
  (11.3); haptics rate-limited 60ms (no repeated vibration).
- Rotation: layouts are container/width-driven; landscape 844×390 docks
  the sidebar (no bottom nav) — verified in screenshots.
- Button composition: ref-forwarding test added (React 19 ref-as-prop);
  asChild+loading composition covered post-11.4-fix.
- Patient-file E2E flake (11.3): not reproduced in subsequent full runs
  (11.4: 18/18 twice; 11.5: see PR CI). No timeout masking applied.

## Performance and bundle

No new dependencies; bottom nav/sheets are CSS + existing primitives.
Entry bundle impact negligible (recorded in PR CI build output; budget
enforcement is 11.10). No clinical data cached anywhere new; localStorage
unchanged (session token + layout prefs + haptics pref only).

## Compatibility matrix (emulated)

| Viewport | Layout | Bottom nav | Notes |
| --- | --- | --- | --- |
| 320×568 | compact | yes | dashboard wraps cleanly; stats 2-col |
| 360×800 | compact | yes | STATUS chip visible (fixed) |
| 390×844 | compact | yes | reference phones |
| 430×932 | large mobile | yes | — |
| 768×1024 | tablet portrait (sidebar docked ≥672 container) | no | desktop layouts |
| 834×1194 | tablet portrait | no | — |
| 1194×834 | tablet landscape | no | week grid full width |
| 844×390 | mobile landscape (docked) | no | sidebar visible — intentional at ≥672px container |

Real-device verification (touch latency, keyboard behavior, safe areas on
hardware) remains outstanding and is listed for 11.11.

## Regression inventory

Vitest 266 (264 + shell bottom-nav/More gating test + Button ref test),
Playwright 18, lint back at the 15-warning baseline, arch OK. Backend
suites unaffected (no backend changes). Shell-layout tests now scope
sidebar queries to the `Navigation` landmark because the bottom `Primary`
nav legitimately duplicates destination names — assertions strengthened,
not weakened.

## Remaining for later subphases

- 11.6 PWA installability (manifest link/icons/theme), 11.7 offline shell.
- 11.8 auth composition (plum panel redesign) + error taxonomy.
- Dashboard 360px stats wrap (Registered below fold at 320px) — acceptable
  scroll, revisit in 11.11 polish if desired.
- Real-device pass (11.11).
