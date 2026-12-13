# Phase 13.4 Report — Application shell, navigation & workspace engineering

The shell was already mature (persisted sidebar width/collapse, Cmd+K,
patients scroll restore, capability-gated nav). This phase generalized and
hardened it rather than rebuilding it.

## Implemented (commit `7074885`)

- **Scroll restoration generalized:** per-pathname in-memory positions for
  every route (was `/patients` only), restored on Back/Forward (POP),
  top-reset otherwise. Positions are numbers only — no clinical content,
  cleared with the shell on sign-out.
- **Keyboard:** added `Cmd/Ctrl+\` sidebar toggle alongside the existing
  `Cmd/Ctrl+K` palette (repeat-guarded, modifier-only so text entry and IME
  are unaffected). No single-key shortcuts added.
- **Intent prefetch:** hovering/focusing a primary nav item prefetches that
  route's lazy chunk once (`prefetchRouteChunk` in RoutePages, same module
  specifiers as the lazy routes). No patient/clinical data is prefetched.
- **Header hygiene:** `useShellHeader` now resets to the default title on
  unmount, so a page's title/actions/filters can never leak into the next
  workspace. Patient record sets `Patients › {name}` breadcrumbs (identity
  from the loaded record only, never from the URL).
- **Account footer:** shows role (Super Admin/Admin/Staff) instead of the
  email address; email remains only in the account menu label.
- **Mobile bottom nav:** active item (and More, when active) uses the shared
  pill motion (`layoutId`, responsive spring), matching the desktop sidebar.
- **Skip link:** "Skip to content" is the first focusable element in the
  shell; content region is `id=main-content` with `tabIndex={-1}`.
- **Calendar state:** view mode persists in localStorage (non-sensitive
  preference); cursor date persists per signed-in user in sessionStorage.
  Verified live: switch to Month → navigate away → back → still Month.
- **Cleanup:** removed the duplicate route-fade wrapper added in 13.3 —
  AppShell's built-in `motion-safe:` fade is now the single owner (13.3
  verified downstream that pagination state, not the duplicate wrapper,
  was the issue; there is one fade again).

## Preserved (already existed, verified in code)

- Sidebar width (180–420 clamp) + collapsed persistence; resize handle with
  keyboard support; focus-trapped mobile drawer with Motion drag-to-close;
  unsaved-changes protection on the patient form; capability-gated nav from
  the single `current_staff_access` snapshot; bottom nav hidden on patient
  routes to protect sticky save actions; static-only PWA caching.

## Ardia inspection (actual)

- Expanded sidebar: grouped Practice/Administration, active pill, role
  footer ("Super Admin"), search trigger with shortcut hint.
- Record page header: breadcrumb `Patients › {name}` renders.
- Calendar: Month selection persisted across navigation away and back.
- Skip link present as first focusable element.
- Production origin: new build verified signed-in (NEXT UP hero present).
- Not exercised: drawer swipe gesture and OS reduced-motion emulation
  (no touch/viewport controls in this Ardia build) — both follow library
  behavior (Motion drag thresholds; MotionConfig `reducedMotion="user"`
  plus the global CSS guard) and remain documented limitations.

## Dependencies

None adopted or removed. `motion` usage extended to the mobile pill and
prefetch plumbing only.

## Commit

Implementation: `7074885` on `feat/post-phase-11-work`
("feat(phase13.4): shell and navigation refinement"); this report follows.
Deployed to Cloudflare Pages production per standing authorization; not merged.
