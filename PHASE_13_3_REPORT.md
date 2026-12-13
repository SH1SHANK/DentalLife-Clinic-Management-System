# Phase 13.3 Report — Advanced motion, animation & interaction engineering

## Dependency adopted

- **`motion` (`motion/react`)** — Context7-verified API (MotionConfig
  `reducedMotion="user"`, spring transitions, `layoutId`/`LayoutGroup`,
  drag, `animate()`). Used only for spatial animation; CSS transitions and
  Tremor keyframes remain authoritative for color/opacity/press/focus.
  Precache grew ~200KB raw (budget-checked at build: 2,495KiB of 3,072KiB).
- No other animation engine. Vaul was evaluated and **not** adopted: the
  existing focus-trapped drawer plus Motion drag covers swipe-to-close
  without replacing accessible overlay behavior.

## Motion system (`src/shared/lib/motion.ts`)

- Springs: `responsive` (550/32, selection), `layout` (380/34, repositioning),
  `gesture` (320/30, drag release). Shared `easeOut` cubic-bezier matching
  the CSS `--ease-out` token.
- `MotionConfig reducedMotion="user"` at the app root: transform/layout
  animation disables under `prefers-reduced-motion` while opacity feedback
  persists (in addition to the existing global CSS 60ms cap). Count-ups
  render final values instantly under reduced motion.

## Implemented improvements

- **Sidebar active pill:** the active-route white pill now travels between
  items as one persistent element (scoped `layoutId` per sidebar instance
  via the existing `pillId`); collapsed/expanded share the instance.
- **ToggleGroup segmented pill:** shared indicator inside the primitive
  (per-instance `LayoutGroup` + tracked value), so the calendar
  Day/Week/Month switcher — and any future segmented control — animates as
  one object. Content paints immediately; keyboard interaction unchanged.
- **Mobile drawer gesture:** panel springs in, drag-to-close with
  −72px / −0.4px·ms⁻¹ thresholds and elastic resistance; Escape, scrim and
  focus trap unchanged.
- **Route transitions:** restrained 160ms fade/y keyed by pathname; previous
  page unmounts immediately (no exit retention — no stale clinical content,
  identity-safe).
- **Dashboard figures:** operational counts count up on change
  (`animate()` + `easeOut`), meter bars transition width; settled value is
  exposed via `aria-label` so assistive tech hears the real number only.
- **Preserved:** CSS press feedback (buttons, checkboxes, radios, toggle),
  origin-aware Radix overlay animations, dialog timing from 13.1, sonner
  toast stacking, haptics policy (selection-only).
- **Removed:** the drawer's old CSS-only slide-in (superseded by Motion
  spring/drag ownership of the same transform — one owner per property).

## Ardia inspection (actual)

- Dashboard: figures settle to correct values (1/12/1/0/3); no console
  errors. (One initial 25s load timeout was Vite re-optimizing the new
  `motion` dependency in dev — production build unaffected.)
- Calendar: Month toggle checked-state and pill position correct after
  switch; month grid renders normally.
- Sidebar: active pill visible on the active route in collapsed rail.
- Production origin: signed in on the new build; shell and NEXT UP hero
  render normally.
- Not exercised: drawer swipe (no touch/viewport emulation in this Ardia
  build) and OS-level reduced-motion emulation — both code paths follow
  the libraries' documented behavior (drag thresholds; MotionConfig user
  setting) and are noted as limitations, not verified interactions.

## Limitations / deferred

- Dialog/popover/menu motion stays CSS/Radix (already origin-aware and
  interruptible); springs are reserved for layout/drag/selection.
- Command palette motion polish belongs to 13.5; shell structure to 13.4.
- No numeric animation on identity values (OP numbers, times, measurements)
  by design.

## Commit

Implementation: `263b772` on `feat/post-phase-11-work`
("feat(phase13.3): spring motion system with shared selection indicators");
this report follows. Deployed to Cloudflare Pages production; not merged.
