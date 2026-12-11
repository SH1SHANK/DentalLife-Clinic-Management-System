# Phase 11 — Implementation Plan (revised after 11.0 review)

Authority: `PHASE_11_AUDIT.md` (defects D1–D16 plus the expanded
per-primitive/route/workflow register). Phase 11 is a comprehensive product
experience transformation — visual identity, design system, every primitive,
desktop and mobile experience, native motion, PWA, offline resilience, and
accessibility — not incremental defect correction. DESIGN.md is a living
document, not a constraint; the DentalLife brand and clinical character are
preserved while the system is improved wherever justified.

Non-negotiable engineering constraints (all subphases)

- Native-first motion/browser capabilities. No Motion, GSAP, React Spring,
  or other heavyweight animation dependencies.
- No persistent clinical-data caching; no durable offline clinical mutation
  queue; no unsafe optimistic clinical writes (matrix in 11.9).
- No artificial loading delays; no weakening of authorization, revision, or
  idempotency guarantees; no unapproved destructive database operations.
- No production deployment in Phase 11 without separate explicit approval.
- Phase 10 Free-tier efficiency preserved (no new always-on infrastructure).
- Accessibility and performance verified *during* each subphase, not only
  in 11.10. The 769-check behavioral baseline is preserved or replaced by
  documented equivalents.

Principle sources: the operator-supplied 58 principles (ux-motion 20,
ui-principles 19, ui-principles-3 19) are the target authority. They were
**not present in the conversation history available to the agent nor on
disk** at 11.0; `.agents/skills/` currently holds clearly-labeled authored
distillations from local impeccable references. When the supplied texts are
pasted in, they replace the distillations verbatim and references here are
updated. Principles are applied selectively, not mechanically.

## 11.1 — Visual Identity and Design System

Comprehensively evaluate palette, typography, spacing, surfaces, borders,
elevation, radii, iconography, and hierarchy. Improve appearance including
semantic colours and interaction states (hover/active/disabled/focus/
selected/invalid). Remove duplicate font loading (Google Fonts link dropped;
self-hosted fontsource only). Produce a cohesive premium clinical language:
refined token values in `src/shared/styles/index.css` + `shell.css`, updated
`DESIGN.md` (tokens, rules, elevation, icon stroke convention). Preserve the
Evidence Journal character (plum brand panel, blue action ink, pink form
register, ranked figures) while elevating contrast, depth separation, and
state clarity.

Acceptance: token diff reviewed token-by-token; contrast ≥4.5:1 body /
≥3:1 large at token level; screenshots dashboard/patients/calendar/sign-in
before/after at desktop+mobile; zero regressions (769 suite); fonts load
from exactly one source (network panel).

## 11.2 — Complete UI Primitive Engineering

Inspect and improve all 24 primitives, 5 composites, and shell components.
Build a development-only showcase (`/_showcase`, `import.meta.env.DEV`
route) rendering every primitive in default/hover/pressed/focused/
selected/disabled/invalid/loading/keyboard/touch/reduced-motion states.
Refactor inconsistent APIs and duplicated styles (e.g. close-button and
focus-ring repetitions), align sizes to touch guidance (≥44 px on coarse
pointers, 16 px input text on mobile), and add only justified primitives
(Progress extracted from the upload row; others assessed and recorded).
Settle the Request-access physical-click anomaly (D9) with real pointer
interaction and a browser regression test.

Acceptance: showcase screenshots (desktop+mobile, normal+reduced-motion);
state matrix complete per primitive; D9 root-caused or closed with test;
769 suite green; arch check green.

## 11.3 — Motion, Haptics and Feedback

Centralized motion tokens (`--duration-*`, `--ease-*`) in the design system;
purposeful native CSS/WAAPI transitions for menus, dialogs, popovers,
drawers, buttons (press), selections, lists, and route changes —
origin-aware where Radix provides anchors, exits faster than entrances,
interruptible, stable loading transitions (no skeleton flash <400 ms where
avoidable). Capability-aware haptics: `navigator.vibrate` only where
supported, only as redundant confirmation, with an in-app disable preference
(persisted locally, non-clinical). Sonner refinement: stacking order,
dedupe of identical messages, progress on long actions, timing per message
class, screen-reader polite/assertive use, actionable recovery buttons.

Acceptance: motion-capture style before/after (normal + reduced-motion) for
dialog/menu/drawer/route transitions; haptics verified absent on iOS
simulation and present-only-as-redundant on Android; toasts audited against
every `notify*` call site; no new animation dependencies.

## 11.4 — Desktop Application Experience

Reevaluate every desktop route and the shell: sidebar information
architecture, contextual header actions, search placement, keyboard
shortcuts (palette, `/`, navigation), table density, calendar density,
workspace max-widths, and split-pane layouts where they measurably cut
navigation (e.g. patient list + record pane, calendar + day detail).
Optimize for mouse, keyboard, trackpad (wheel horizontal scroll in week
view), and large displays (content does not stretch edge-to-edge).

Acceptance: per-route before/after screenshots; click/keystroke counts per
journey recorded vs 11.0; keyboard-only completion of dashboard→patient→
appointment→save path; no route loses clarity at 1920 px.

## 11.5 — Mobile and Tablet Experience

Touch-first redesign of the small-screen experience: bottom navigation
(primary destinations, thumb zone), contextual headers, bottom sheets for
dialogs on ≤sm, sticky actions, safe-area insets, virtual-keyboard handling
(visualViewport-aware footers), 44 px targets everywhere, every route
rebuilt to the stacked-row pattern (no clipped tables — closes D3–D6 by
design, not patch). Gestures only as accelerators with visible button
alternatives; native scrolling and system back behavior preserved.

Acceptance: 360 px screenshots for every route with zero horizontal overflow
and zero clipped primary content; touch-target audit; one-handed task
completion (create patient, book appointment, approve request) timed on
mobile viewport; tablet layouts reviewed at 834 px.

## 11.6 — Production-Quality PWA

Complete installability: manifest linked, correct 192/512/maskable icon
paths, brand theme colors, `display: standalone`, deep-link/start_url
semantics, auth-redirect compatibility when installed (session restore
without bounce), resume behavior (visibilitychange refetch policy). Minimal
versioned service worker with an explicit static-resource allowlist
(shell document, hashed JS/CSS, fonts, icons only). Controlled updates:
waiting-worker prompt, never interrupting unsaved work or pending
mutations; update applies on next natural reload or explicit action.
No persistent-storage request without demonstrated need (assess; default no).

Acceptance: install verified on Android Chrome (real or device-accurate) +
desktop Chrome, manual iOS flow documented; Lighthouse used only as a
secondary signal; offline launch shows shell (with 11.7); SW cache contents
audited (allowlist only); update-prompt test green.

## 11.7 — Offline and Network Resilience

Contextual connectivity UX distinguishing: offline, slow network, backend
5xx/unreachable, expired session, interrupted request, ambiguous mutation
outcome (request may have landed). App shell loads offline; reads show
honest stale/empty states; **no clinical data persisted** in SW caches,
localStorage, or IndexedDB beyond the existing session token. Unsaved form
state preserved in memory across connectivity flaps; unsafe submissions
blocked with explanation, safe reads continue. Reconciliation uses existing
operation IDs/idempotency (patient-file operation_id, revision checks) —
ambiguous outcomes surface "confirming…" then resolve, never blind-retry a
clinical write. No durable offline mutation queue.

Acceptance: offline launch, reconnect, interrupted upload, ambiguous save,
stale asset, account switch, and multi-instance (two tabs) scenarios each
tested (Playwright + manual matrix); zero clinical payloads in caches;
769 suite green.

## 11.8 — Authentication and Error Experiences

Redesign/complete every auth surface (sign-in, request access, setup,
forgot/reset, pending approval, rejected, deactivated) with consistent
feedback and recovery. Instrument and fix intermittent authorization
redirects (D13) without weakening checks. Complete error taxonomy with
designed screens: 404 (route), 403/forbidden capability, offline,
backend-unavailable, session-expired (preserve destination + unsaved work),
stale-version (post-update mismatch), unexpected error (ErrorBoundary with
recovery copy). Produce the operator decision package for access-request
abuse protection and terminal-row retention — options costed, **no silent
destructive implementation**.

Acceptance: every auth/error state screenshotted (desktop+mobile);
redirect instrumentation report with root cause + regression test; decision
package delivered (implementation only if approved).

## 11.9 — Clinical Workflows and Optimistic UI

Browser-driven task measurement for every journey (patient create/edit,
appointment book/reschedule/status, clinical record + amendment, file
upload/finalize/delete, team invite/approve/reject/deactivate, profile,
settings/Google connect, global search): clicks, inputs, waits, validation
errors, recovery steps — before/after. Reduce decisions/dialogs/repeats via
progressive disclosure, inline validation, contextual actions, defaults.
Optimistic mutation safety matrix per operation: **optimistic** (safe,
reversible, server-idempotent), **provisional** (pending state shown until
confirmation), **authoritative** (no optimistic presentation: clinical
finalization, authorization changes, deletions, payments-equivalents).
Undo only where a genuine server reversal exists. Revision conflicts,
authorization, and idempotency preserved end-to-end (ConflictResolution
flows retested).

Acceptance: journey metric table before/after; safety matrix reviewed
against RPC semantics; conflict/optimistic rollback tests green; no
authoritative action ever renders unconfirmed state as settled.

## 11.10 — Performance and Accessibility

Entry JS <500 kB raw enforced in CI **and** total initial transfer measured
(entry + preloads) to prevent artificial splitting wins. Profile React
renders (Calendar/Dashboard), cold startup (throttled 4×CPU + Slow 4G),
mobile memory at scale, animation frame times, LCP/CLS/INP. WCAG 2.2 AA:
keyboard everything (including full grid-pattern calendar), focus
restoration after dialogs/route changes, screen-reader semantics (landmarks,
labels, live regions for async), contrast tokens, 44 px touch targets,
reduced motion, forced-colors mode. A11y/perf checks run in *every* prior
subphase's acceptance, not only here.

Acceptance: CI budget green; CWV table vs 11.0 baseline; axe-core (or
equivalent) clean on all routes; keyboard-only journey recordings;
forced-colors screenshots reviewed.

## 11.11 — Integrated Product Acceptance

Complete visual/functional/a11y/PWA/offline/network-failure verification;
769 baseline preserved with added coverage; real desktop + mobile browser
workflows including installed PWA where devices are available, explicitly
distinguishing emulation from device evidence; before/after visual
comparisons and measured workflow improvements; `PHASE_11_REPORT.md`;
successful remote CI; **stop for merge approval** (deployment separate).

## Sequencing

11.1 → 11.2 are executed immediately under this revision (review stop after
11.2). 11.3–11.5 then reshape motion/layout; 11.6/11.7 build on the frozen
design system; 11.8/11.9 depend on instrumentation from 11.2–11.5; 11.10
hardens throughout and proves at the end; 11.11 integrates.

**Status (2026-12-11):** 11.0–11.14 complete on PR #9 (see
`PHASE_11_3_REPORT.md`, `PHASE_11_4_REPORT.md`, `PHASE_11_5_REPORT.md`,
`PHASE_11_6_REPORT.md`, `PHASE_11_7_REPORT.md`, `PHASE_11_8_REPORT.md`,
`PHASE_11_9_REPORT.md`, `DEPENDENCY_MODERNIZATION_AUDIT.md`,
`PHASE_11_10_REPORT.md`, `PHASE_11_11_REPORT.md`, `PHASE_11_12_REPORT.md`, `PHASE_11_13_REPORT.md`, `PHASE_11_14_REPORT.md`). **Dependency policy amended
at 11.6, applied at 11.7:** established packages are preferred over
hand-rolled browser infrastructure where they materially improve reliability
(vite-plugin-pwa + Workbox for PWA; TanStack Query adopted at 11.7 as the
in-memory server-state layer) — phased constraints remain: no persistent
clinical caching, no unsafe mutation replay, no automatic update
interruption, no heavyweight animation frameworks.

**Roadmap correction (2026-12-11, finalized 11.8):** the canonical Phase 11
sequence is 11.0–11.16:
11.9 — Clinical workflows and optimistic UI ·
11.10 — Visual depth and elevation architecture ·
11.11 — Surface, material and tonal refinement ·
11.12 — Tactile controls and spatial interaction ·
11.13 — Typography, composition and visual craftsmanship ·
11.14 — Application-wide aesthetic refinement ·
11.15 — Performance and accessibility (the entry-JS <500 KB budget lives
here, not in 11.10) ·
11.16 — Integrated product acceptance.
Detailed sections above specify 11.1–11.11 as originally written; where they
conflict with this sequence (11.10/11.11 scopes, terminal acceptance), this
correction wins. Final integrated acceptance (incl. `PHASE_11_REPORT.md`,
real-device verification, stop for merge approval) is 11.16.
