# Phase 11.11 — Surface, Material and Tonal Refinement

Branch: `codex/phase-11-product-experience` (PR #9). Pure CSS/token work on
top of the 11.10 elevation system; no new dependencies (native CSS only).

## 1. Initial material audit

Before-state = the 11.10 after-captures (`docs/phase-11/visual-before/`,
22 shots: all routes at 1280/390 plus dashboard at 320–1920). Findings:

- Canvas (`#f3f5f7`) sat only 1.15:1 below the white workspace surface —
  cards separated from the page almost exclusively by hairline borders.
- Sidebar, workspace, and page background were near-identical whites/blues;
  navigation separation relied on the border alone.
- Table header rows were bare (no tonal step), selected rows used the
  generic muted tone, and the mobile patients list sat directly on canvas.
- Borders did all the work everywhere: every container the same 1px
  `border-border`, no subtle/standard/strong step discipline, and no
  top-edge highlight on raised surfaces.
- Corner radii were sane (3/8/12/14/pill) but undocumented as families and
  the sheet radius (16px) existed only as an arbitrary Tailwind class.
- Accent discipline was already good (clinical blue actions, plum brand
  only) but undocumented as rules.

## 2. Design-reference findings

From Linear/Raycast/macOS-class systems: tonal steps do most of the work
(shadow only reinforces); neutrals carry a deliberate temperature (here:
cool blue-grey, matching the clinical identity rather than warm grey);
selected states are a soft tint of the accent, never saturated; borders
step down in prominence as elevation rises (floating surfaces need less
border because the shadow ring separates them); radii follow containment
(inner elements one step smaller than their container).

## 3. Semantic surface & palette specification

Canonical tokens (`src/shared/styles/index.css` @theme):

| Role | Token | Value | Contrast evidence |
| --- | --- | --- | --- |
| Canvas | `--color-surface-canvas` / `--color-background` | `#eceff3` | text 12.03:1, muted 6.11:1 |
| Workspace | `--color-surface` | `#ffffff` | muted 7.04:1 |
| Navigation | `--color-surface-nav` | `#e4eaf1` | step below canvas, + edge shadow |
| Recessed | `--color-surface-recessed` (= surface-low) | `#e3e9f0` | muted-on-recessed 5.76:1 |
| Raised content | surface + elev-1/2 | white | — |
| Selected | `--color-surface-selected` | `#e7f1f8` | soft blue tint, label+icon retained |
| Disabled | `--color-surface-disabled` | `#e8edf2` | legible de-emphasis |
| Overlay | popover/card white + elev-4/5 | — | ring shadow separates |

Neutrals refined (all cooler/deeper, measured): background
`#f3f5f7→#eceff3`, surface-low `#eaeef2→#e3e9f0`, surface-high
`#dde4ec→#d3dde8`, divider `#e0e7ee→#d5dee8`, border-strong
`#c3cedb→#aebfd2`, text-muted `#535f6d→#4c5a6b`, outline `#7b8491→#6d7a8a`.
Every text pair meets or exceeds its previous ratio (script-computed,
values in §6). Accent rules (documented in DESIGN.md): blue = actions,
selection, focus, information; plum = brand expression only (AuthShell
accent bar, wordmark contexts); status colors only where they carry
meaning, always paired with text/icons.

## 4. Border, edge & corner architecture

- Border steps: `--color-border-subtle` (dividers), `--color-border-standard`
  (control edges), `--color-border-strong` (emphasized separation) —
  existing `border-border` consumers inherit the refined ladder values;
  floating surfaces rely on their ring shadow over border prominence.
- Edge highlights: elev-1/elev-2 gained a top inset highlight
  (`inset 0 1px 0 white/55%` / 28%) so raised surfaces catch light
  consistently with the 11.10 shadow direction.
- Corner families: small 3px (chips), control 8px (buttons/inputs/menus),
  container 12px (cards/dialogs), sheet 16px (new `--radius-sheet` token,
  bottom sheets only), pill for badges/indicators only. Nested elements use
  the next-smaller step (documented in showcase).

## 5. Component material mapping

- **Buttons:** primary elev-2 with top highlight; secondary elev-1+ring;
  ghost/link flat. **Inputs/textarea/select:** recessed wells on
  surface-low (placeholder muted at 5.76:1 on the well). **Menus/select
  content/popovers:** elev-4 floating surfaces distinct from recessed
  triggers. **Cards/tables:** elev-1 white surfaces on the deeper canvas;
  table header rows now carry the recessed tone; selected rows use
  surface-selected. **Calendar:** container elev-1 (shadow-none removed),
  grid lines inherit the refined divider. **Checkbox/radio/toggle:** flat
  with borders (state by fill, not elevation). **Badges/alerts:** flat
  semantic tints (unchanged, AA-verified). **Dialogs/sheets/toasts:**
  elev-5/6 as 11.10. **Skeletons:** recessed. **Mobile patients list:**
  now sits on an elevated card surface instead of raw canvas.
  **Dashboard:** tonal bands retained (no card soup); hero elev-1.

## 6. Accessibility & rendering measurements

Contrast (script-computed WCAG ratios): text/canvas 12.03, muted/canvas
6.11, muted/recessed 5.76, muted/white 7.04, outline-on-recessed 3.58
(non-text), border-strong-on-white 1.88 (decorative separation, paired with
shadows), divider-on-white 1.36 (hairlines, paired with tonal steps).
All text pairs ≥ prior values; focus rings and selected-state icons/labels
unchanged. Bundle: entry JS 613,365 B raw / 188,168 B gzip (11.10:
613,365 / 188,162 — unchanged), CSS 116,362 B raw / 23,422 B gzip
(+~1.8 KB raw of tokens). No blur/filter/will-change added; shadows are
static paint-only. Existing Playwright visual snapshots pass at their
original tolerances (no widening) — the material delta is visible in the
side-by-side captures without breaking regression baselines.

## 7. Token consolidation inventory

- New canonical semantic surface/border tokens supersede ad-hoc pairings;
  legacy `--shadow-xs/sm/md/lg/overlay` retained as documented aliases of
  the elev levels (consumers migrated implicitly via the alias values).
- Sidebar surface now resolves through `--color-surface-nav` (single
  source) instead of a one-off hex in the shell block.
- No hard-coded hex colors exist in component TSX (grep-verified);
  `--radius-sheet` replaces the arbitrary sheet radius class value.
- Component-specific overrides reviewed: calendar `shadow-none` removed;
  remaining feature status colors kept intentionally (clinical semantics).

## 8. Outstanding engineering findings (§18)

- **ABA-safe rollback (done, `0a48899`):** optimistic status rollback is
  reference-fenced — only the exact object the operation applied is
  restored; newer writes (even with identical values) fence it out.
  Unit-tested including the A→B→A sequence.
- **HTTP-cache claim corrected:** with full headers captured (Date only;
  no Last-Modified/ETag/Cache-Control), there is no heuristic-freshness
  basis (RFC 9111 §5.5) and authorized responses need explicit freshness
  to be stored (§3.5) — the stronger earlier wording is replaced in both
  reports. Explicit `no-store` on API responses remains a hosting-layer
  operator option; the app itself never caches API traffic (SW + memory
  only), so this is defense-in-depth, not a current exposure.
- **Authorization freshness:** accurate event-triggered specification
  stands (11.10 §9); no timer-bound claim remains.
- **Access-request retention:** 30-day terminal proposal still pending
  operator approval; nothing implemented.

## 9. Regression inventory

Vitest 303 passed, Playwright 39 passed, lint at baseline, arch OK
(207 files), precache validation green (58 entries). Screenshots:
`docs/phase-11/visual-before/` (11.10 before-state = 11.11 audit state) vs
`visual-after/` (11.11 material state), 22 captures across
320/390/768/834/1024/1280/1440/1920.

## 10. Remaining limitations

- Dark-scheme material values exist only in the shell token layer (the app
  is light-scheme today); a full dark material pass belongs with any future
  dark-mode phase.
- Elevation/material is intentionally restrained; 11.12 owns dynamic
  tactile elevation changes on interactables.
- Hosting-layer `no-store` headers for API responses remain an operator
  decision (§8).

Commits: `0a48899` (ABA-safe rollback + HTTP-cache correction),
`29c0e1f` (material system), `18e7867` (report/evidence) + this
SHA-recording commit. Remote CI on PR #9 at `18e7867`: all three jobs
green.
