---
name: ui-principles-3
description: Responsive, accessibility, performance, offline, and hardening principles for DentalLife. Use for layout, PWA, touch, and mutation-safety decisions.
---

# UI Principles III — Responsive, A11y, Performance, Offline (19 principles)

Provenance: distilled for Phase 11 from the impeccable skill references
(`audit.md` diagnostic scan — accessibility, performance, theming,
responsive, implementation integrity — and `foundations.md`). The originally
supplied `ui-principles-3` file was not located on disk; replace verbatim
if provided. Companion policies: `ux-motion` (animation),
`ui-principles` (flow), `frontend-design` (Operate-mode restraint).

## Responsive & touch (1–4)

1. Designed at 360 px first-class, verified at tablet (~834) and desktop;
   tables must transform (cards/stacked rows), never clip columns offscreen.
2. Touch targets ≥44 px on coarse pointers; primary actions thumb-reachable
   (sticky save bars on long forms).
3. Safe-area insets honored for installed PWA chrome; no content under
   viewport notches/home indicators.
4. Layout uses fluid spacing/tokens; no horizontal scroll at any width.

## Accessibility (5–9)

5. Contrast: body text ≥4.5:1, large text ≥3:1 — checked at the token, not
   per-component. Status never by color alone (icon + text label).
6. Every control labeled; errors linked with `aria-describedby` and
   announced; focus visible at all times with the DESIGN.md focus token.
7. Focus moves into dialogs on open and returns to the trigger on close;
   full keyboard completion of every clinical task.
8. `prefers-reduced-motion` path for every animation (see ux-motion #12);
   shake/flash never the only error signal.
9. Tabular numerals for times, counts, OP numbers, phone numbers.

## Performance budgets (10–13)

10. Initial JS budget: entry chunk <500 kB raw (Phase 10 ended at 564 kB —
    the Phase 11 reduction target); route-level lazy loading preserved.
11. No CLS: reserve geometry for async content (skeletons match final
    layout); images/fonts declared with size or `font-display: swap` from a
    single source (never both Google Fonts and fontsource).
12. Measure, don't assume: cold-start, LCP/CLS/INP, and low-end mobile CPU
    throttling are acceptance data, recorded per subphase.
13. Memory: no unbounded lists (virtualize/paginate beyond ~200 rows);
    revoke object URLs; lazy-load media.

## Offline, PWA & mutation safety (14–19)

14. The app shell must load offline (service worker, app-shell cache only).
    Clinical data is never persistently cached client-side beyond the
    Supabase session token; no offline mutation queues — offline writes are
    refused honestly with retry when back.
15. Installability: manifest linked from `index.html` with correct icon
    paths and current brand colors; iOS gets manual install guidance (no
    `beforeinstallprompt`), Android install prompt only from that event.
16. Optimistic mutations only where the operation is idempotent and safely
    reversible (e.g. status toggles with rollback); never optimistic for
    authorization, clinical finalization, billing, or file deletion —
    those show pending until the server confirms.
17. Network recovery: transient failures retry with bounded backoff + jitter
   and surface "You're offline — changes not saved" instead of silent loss;
   session restoration never flashes a wrong-role or signed-out screen.
18. Haptics (`navigator.vibrate`) only where supported (Android Chromium),
    only as redundant confirmation of a visible state change, never as the
    sole feedback and never on iOS assumptions.
19. Verify at real sizes: every subphase ships desktop/tablet/mobile
    screenshots and records concrete defects found, with location,
    severity, user impact, violated principle, correction, verification.

## Review criteria

- [ ] 360 px / 834 px / 1440 px screenshots attached; no clipped content.
- [ ] Keyboard-only completion check on touched flows; contrast at token level.
- [ ] Offline reload screenshot; no clinical data in Cache Storage.
- [ ] Bundle delta and cold-start timing recorded against the §Phase-11 baseline.
