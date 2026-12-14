---
name: DentalLife
description: Clinic records and scheduling for one dental practice, surfaced as an evidence journal.
colors:
  primary: "#2563eb"
  primary-hover: "#1d4ed8"
  primary-active: "#1e40af"
  primary-soft: "#eff6ff"
  secondary-pink: "#c94b86"
  tertiary-plum: "#58356d"
  success: "#2f855a"
  warning: "#c97a16"
  danger: "#c53030"
  background: "#f9fafb"
  surface: "#ffffff"
  surface-low: "#f3f4f6"
  surface-high: "#e5e7eb"
  divider: "#e0e7ee"
  border-strong: "#c3cedb"
  text: "#272d35"
  text-muted: "#535f6d"
  outline: "#7b8491"
  outline-light: "#dce2ea"
  form-accent: "#256d99"  # 11.4: unified with workspace primary
  form-accent-hover: "#1d5a80"
  scheduled-ink: "#1d5779"
  completed-ink: "#216142"
  cancelled-ink: "#9b2222"
  no-show-ink: "#444d57"
typography:
  display:
    fontFamily: '"Outfit Variable", "Outfit", ui-sans-serif, system-ui, sans-serif'
    fontSize: "3rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  headline:
    fontFamily: '"Outfit Variable", "Outfit", ui-sans-serif, system-ui, sans-serif'
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  body:
    fontFamily: '"Manrope Variable", "Manrope", ui-sans-serif, system-ui, sans-serif'
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: '"Manrope Variable", "Manrope", ui-sans-serif, system-ui, sans-serif'
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "0.14em"
rounded:
  sm: "3px"
  md: "8px"
  lg: "12px"
  xl: "14px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "12px"
  md: "24px"
  lg: "40px"
  xl: "64px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 10px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 10px"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 10px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    height: "44px"
    width: "100%"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
    padding: "24px"
  status-chip:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.scheduled-ink}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
---

# Design System: DentalLife

<!-- impeccable:design-map -->
Name: DentalLife
Colors: primary: primary #256d99; secondary: secondary-pink #c94b86; tertiary: tertiary-plum #58356d; neutral: success #2f855a; primary: primary-hover #1d5a80; primary: primary-soft #e7f1f8 (+8 more in the sidecar)
Fonts: Outfit Variable (display, headline); Manrope Variable (body, label)
Spacing: xs 4px, sm 12px, md 24px, lg 40px, xl 64px
Radius: sm 3px, md 6px, lg 10px, xl 14px, pill 9999px
North Star: "The Evidence Journal"
Rules:
- The One Accent Rule. Blue marks action and currency, and may tint one functional band per screen (masthead or day track); data graphics may use the status inks.
- The One Action Colour Rule (11.4). Clinical blue is the action ink on every surface, including patient forms. The patient form keeps only its larger text (16px+) and 44px controls from the old accessibility register — no separate colour system.
- The Ranked Figures Rule. Numbers that lead a region are set in one shared field and differ by size and weight, never by equal cards.
- The Kicker Rule. Section labels are small-caps tracked labels; a kicker never sits above the page title.
- The Flat-By-Default Rule. If a surface is part of the page, it has a border and no shadow.
- The No-Halo Rule. No zero-offset colored glow, no inset bevel, no gradient fill on controls.
Elevation:
- Overlay: 0 0 0 1px rgb(39 45 53 / 0.1), 0 10px 28px -14px rgb(39 45 53 / 0.28) (`--shadow-overlay` token)
- Focus: 0 0 0 0.22rem rgb(57 141 187 / 0.22) (`--shadow-focus` token)
Don't:
- Don't put shadows on cards, sections, or tables; shadows belong to floating layers only.
- Don't build equal stat-card rows for metrics.
- Don't add icon tiles, glass/blur decoration, dot textures, or gradient fills.
- Don't introduce a serif or monospace face as a costume for "editorial".
- Don't place a kicker above a page title, or use one accent color as large background fields.
- Don't nest cards, or turn a table into ruled-paper decoration.
Do:
- Do separate with 1px hairlines and whitespace before reaching for a container.
- Do set every leading number in the figure field, ranked by size on a shared baseline.
- Do use tracked uppercase kickers for section labels and table heads.
- Do keep all colors on the existing tokens; status inks only for real states.
- Do keep the patient form's accessibility sizing (44px controls, 16px+ text) — with the shared blue action ink (11.4).
- Do use tabular numerals for times, counts, OP numbers, and phone numbers.
## Shared UI Architecture

- `src/shared/styles/index.css` + `src/shared/styles/shell.css`: Semantic `--shell-*` and `.app-shell` / `.app-shell-layer` / `.app-shell-scroll` tokens (clinical blue default; `.patient-form-scope` carries the larger text/44px sizing register in the same blue).
- `src/shared/ui/primitives/`: 24 Radix/Tailwind UI primitives, including the canonical `Button` (`default`, `primary`, `secondary`, `muted`, `destructive`, `danger`, `outline`, `ghost`, `link`).
- `src/shared/ui/composites/`: Reusable interactive composites (`ConfirmDialog`, `FilterMenu`, `HoverHighlightList`, `Menu*`, `Popover*`).
- `src/shared/ui/shell/`: Modular application shell (`AppShell`, `DesktopSidebar`, `MobileDrawer`, `ShellHeader`, `ShellTabs`, `shell-context`).
- `src/app/layout/ShellLayout.tsx`: Application-specific navigation and route adapter.

## Phase 11.1 revision (visual identity)

- **Palette deepened, not replaced.** Primary blue `#256d99` (5.6:1 on white),
  hover `#1d5a80`, new active `#184a6b`; plum `#58356d`; background `#f3f5f7`
  with a clearer surface ladder (surface → surface-low → surface-high);
  promoted `--color-border-strong` and `--color-hover-subtle` tokens.
  Status inks unchanged (all ≥4.5:1 pairs already verified).
- **Radii softened one step:** md 8px, lg 12px (sm/xl unchanged) — controls
  and cards read as one family again.
- **Elevation tokenized:** `--shadow-overlay` is the only floating shadow;
  flat-by-default for in-page surfaces stands.
- **Fonts single-sourced:** self-hosted `@fontsource-variable` only; the
  Google Fonts `<link>` was removed (one transfer, no FOUT swap between
  two systems).
- **Iconography:** Lucide at strokeWidth 1.75–2, size-4 in controls,
  size-5 in navigation; never mix filled icon fonts.
- **Interaction states are tokens, not one-offs:** hover/active/disabled/
  focus/selected/invalid must resolve through the semantic tokens above
  (see primitives in 11.2).

## Phase 11.7 revision (server state & connectivity)

- **Server state is TanStack Query, in memory only.** Feature API modules
  stay the data boundary; typed feature-owned query keys embed
  clinic/user/role identity. No persisted query cache, no clinical data in
  storage of any kind. Per-family stale/gc/retry policies live in each
  feature's `api/query-keys.ts`; focus refetch is off globally.
- **Connectivity is a product surface, not a boolean.** One calm inline
  banner for persistent degraded/offline/backend-unavailable/auth-expired
  states; per-feature inline retry for transient failures. Never toast per
  failed request.
- **Critical work is registered, not flagged in the DOM.** Unsaved forms,
  pending mutations, uploads and uncertain outcomes hold critical-operation
  registrations (also coordinated across tabs) so updates never interrupt
  clinical work.
- **Uncertain is a first-class outcome.** A lost save connection reads as
  "may or may not have saved" with a reload-to-check path — never a blind
  retry, never fake success.

## Phase 11.8 revision (authentication & errors)

- **One auth surface:** `AuthShell` (centered card, slim plum accent, brand
  lockup) for sign-in, recovery, access request, account setup and
  access-denied. No split plum panel; plum is branding, clinical blue is
  action.
- **Auth states explain themselves:** initializing / signed-out (plain or
  expired) / recovery / blocked (pending, rejected, deactivated,
  unauthorized, unavailable, verification-failed) / ready. Unavailable is
  never dressed as unauthorized; every blocked state offers Check status.
- **Capability denial is a screen, not a redirect.** Missing capability or
  unknown path renders Access restricted / Page not found with safe
  recovery actions (permitted routes, sign out).
- **Errors are classified, then worded safely** (`shared/lib/errors`):
  kind + generic message + retryable flag; raw backend text never reaches
  the UI. `ErrorState` (page/inline) is the shared surface; persistent
  errors stay near the operation with an explicit recovery action.
- **Password hygiene:** rejected passwords are cleared on failure (email
  retained), duplicate submits are guarded synchronously, and no recovery
  or session material is ever logged or toasted.

## Phase 11.9 revision (workflows & optimistic UI)

- **Optimistic only where the contract makes it safe:** appointment status
  and patient archive/restore patch caches immediately with snapshot
  rollback (atomic server guards make both genuine); profile edits patch
  with rollback. Registration, finalization, access and privilege changes
  remain authoritative-only — success is shown after confirmation, never
  before.
- **Undo only when real:** archive Undo performs the actual restore RPC.
  Appointment status has no Undo because the server only transitions from
  `scheduled` — no cosmetic reversals.
- **Fewer steps to book:** appointments can be booked directly from the
  patient record (identity prefilled), and patient search works by typing
  in every combobox (cmdk values carry searchable text, never bare IDs).
- **Context survives navigation:** the patients list query lives in `?q=`,
  so returning from a record restores the exact search.
- **One mutation lifecycle:** TanStack cache patching + the mutation-safety
  classification replaced the unused 11.3 optimistic reducer.

## Phase 11.10 revision (elevation architecture)

- **Semantic elevation tokens** (`--shadow-elev-recessed/1/2/3/3-up/4/5/6`
  in `src/shared/styles/index.css`): layered contact + ambient shadows,
  one light direction, neutral slate tint. Level −1 recessed wells
  (inputs, skeletons), 1 workspace surfaces (cards), 2 raised controls
  (primary buttons, auth card), 3 floating navigation (header, sidebar
  edge, bottom nav, sticky bars), 4 menus/popovers, 5 dialogs/sheets,
  6 toasts/update prompt. Legacy shadow names alias these levels.
- **Stacking is separate:** `--z-nav/header/bottomnav/dropdown/popover/
  dialog/sheet/update/toast` tokens; no arbitrary z juggling.
- **Tonal first, shadow second:** the surface ladder carries hierarchy;
  elevation reinforces spatial relationships (sidebar edge shadow,
  recessed fields on raised cards) rather than decorating flat layouts.
- Elevation is never the only state indicator; focus rings, borders and
  status colors remain authoritative. No animated shadows, no filters,
  no permanent GPU layers.

## Phase 11.11 revision (surface & material)

- **Semantic surfaces:** canvas `#eceff3` → navigation `#e4eaf1` →
  workspace white → recessed `#e3e9f0` wells → selected soft blue
  `#e7f1f8` → disabled `#e8edf2`. Tonal steps carry hierarchy; elevation
  (11.10 tokens) reinforces it. One canonical source in
  `src/shared/styles/index.css` (`--color-surface-*`, `--color-border-*`);
  legacy shadow names alias the elev levels.
- **Refined neutrals:** cooler, deeper blue-grey ladder (background,
  surface-low/high, divider, border-strong, muted text, outline all
  re-measured; every text contrast pair meets or exceeds its predecessor).
- **Accent discipline:** clinical blue = actions/selection/focus/info;
  plum = brand expression only; status colors only with meaning, always
  paired with text/icons.
- **Borders:** subtle (dividers) → standard (controls) → strong
  (emphasized separation); floating surfaces lean on ring shadows.
  Raised surfaces carry a top-edge inset highlight.
- **Corners:** small 3 (chips) · control 8 (buttons/fields/menus) ·
  container 12 (cards/dialogs) · sheet 16 (bottom sheets) · pill
  (badges/indicators only); nested elements step down one radius.
- **Tables:** recessed-tone header rows; selected rows use the selected
  surface token. Mobile lists sit on elevated surfaces, not raw canvas.

## Phase 11.12 revision (tactile interaction)

- **Press physics:** press-in 70ms (`--motion-ack`), release 150ms
  (`--motion-press`). Primary buttons depress elev-2→elev-1 at scale .99;
  secondary/muted sink to the recessed shadow; outline/ghost tonal press;
  icons compress to .94; links never scale. No text/geometry distortion;
  dimensions never change (loading states stable).
- **Focus feels material:** fields brighten from recessed well to workspace
  surface under the existing ring — acknowledgement without geometry.
- **Selection timing:** `--motion-select` 160ms for checkbox/radio
  indicators; toggle-group items press at .97. Travelling pills are used
  only where they already exist (shell tabs highlight); frequently
  switched segmented controls stay instant by design.
- **Overlays:** Radix transform origins retained (menus/popovers grow from
  their triggers, sheets from the bottom edge, dialogs zoom+fade); exits
  ~50% of entrances; all transitions interruptible (CSS retargets).
- **Gestures:** swipe-to-dismiss evaluated (Vaul/native) and deferred —
  sheets keep explicit close/Escape/scrim paths; revisit criteria in the
  11.12 report. No gesture may dismiss unsaved clinical work accidentally.
- **Reduced motion:** global 60ms cap + `motion-reduce:` scale resets;
  state feedback remains immediate via color/opacity.
- **Haptics:** semantic kinds only (selection/confirm/warning/error),
  60ms rate-limited, preference-gated, capability-aware; never on hover,
  typing, or passive updates.

## Phase 11.13 revision (typography & composition)

- **Semantic type roles** (`--text-display/dialog/page/section/body/meta/
  kicker` in `@theme`): display 24/30 (auth titles, greeting), dialog
  18/24, page 17/22 (shell header), section 15/20, body 14/20, meta 12/16,
  kicker 11/14 tracked uppercase for metadata only. Arbitrary sizes
  migrated; one hierarchy, no per-component invention.
- **Fonts kept on evidence:** Outfit headings + Manrope body — variable,
  self-hosted, tabular figures, distinct clinical voice. Inter evaluated
  and rejected as generic churn. Manrope non-latin subsets are no longer
  precached (loaded online via unicode-range; system fallback offline).
- **Field rhythm:** label→input→error 6px (error hugs its field),
  field→field 20px, group→group 24px — proximity over uniform padding.
- **Numbers:** tabular wherever values align or change (tables, figures,
  times, OP numbers, counts); proportional in prose. One deliberate
  oversized metric (dashboard lead figure), not every number a headline.
- **Icons:** Lucide only, size-4 in controls / size-5 in navigation,
  gap-2 to labels, existing optical offsets retained (checkbox-in-table).
- **Density by context:** comfortable forms/tables, compact calendar,
  airy dashboard bands; no density toggle.

## Phase 11.14 revision (integrated aesthetic)

- **One focal element per screen:** dashboard next-appointment elevated
  strip; pending-access card one level above the directory; patient-record
  identity typography over open section groups.
- **De-fragmentation:** main-column clinical sections are open groups
  (heading rule + spacing), supporting rail content keeps bordered cards.
  Borders where containers matter, whitespace where grouping suffices.
- **Contained tables:** cards and shell content columns are `min-w-0`
  throughout — wide tables scroll inside their container at any text
  scaling; the page never overflows horizontally.
- **Kept deliberately:** auth calmness, dashboard tonal bands (no metric
  card grid), shell composition, all token systems from 11.10–11.13.

## Phase 13.1 revision (primitive tokenization)

- **Tremor primitives now speak DentalLife tokens (light mode):** Button,
  Input, Textarea, Select, Checkbox, RadioGroup, Badge, Card, Table and
  Dialog no longer hardcode Tailwind blue/gray/red palettes. Primary actions
  use `--color-primary` (hover/active from the same ramp) at elevation 2,
  depressing to elevation 1 at scale .99 on press; fields sit on the named
  `--color-input-bg` recessed tint and brighten to surface on focus with the
  primary ring; menus/popovers use elevation 4, dialogs elevation 5 at
  container radius; badges map to the semantic status pairs.
- **Motion tokens applied consistently:** hover 120ms, press 150ms with
  70ms acknowledgement feel via scale, selection 160ms (checkbox/radio
  indicators animate in), dialog entrance 220ms / exit 110ms, shared
  `--animate-hide` exit 110ms. Interruptible CSS transitions only — no new
  animation dependency; the global reduced-motion guard (60ms cap) stands.
- Scoped `dark:` variants inside `.dark` surfaces are preserved as-is; no
  global dark mode is introduced. Full visual-depth (13.2) and spring
  motion (13.3) passes remain ahead — this batch establishes the token
  foundation they inherit.

## Phase 12.2 revision (Tremor palette)

- **Palette source replaced:** the bespoke DentalLife hues (clinical blue
  `#256d99`, blue-grey ladder) are replaced by the Tremor palette values
  (blue-600 primary `#2563eb`, gray-50…400 surfaces/borders, emerald/amber/
  red status ramps) behind the same semantic token names, so features keep
  consuming `primary`/`surface`/`text` utilities unchanged. Patient-form
  high-contrast tokens (`--color-pf-*`) are retained as an accessibility
  exception. Elevation and motion tokens are unchanged. All text pairs
  remain AA on white under the Tremor ramp (gray-500 muted = 4.83:1).
- Deployed to Cloudflare Pages production (branch
  `feat/post-phase-11-work`) and verified signed-in on the production
  origin against the simplified backend.

## Phase 13.2 revision (dimensional minimalism)

- **Surface ladder (Tremor grays):** canvas gray-100 `#f3f4f6` → navigation
  gray-50 `#f9fafb` → content white. Pages read as lifted workspace panels
  on a deeper canvas; the sidebar sits between canvas and content, separated
  by its hairline. Recessed wells stay gray-100 on white content.
- **Elevation strengthened within the same scale:** contact + ambient pairs
  on a neutral gray-900 tint; the sticky shell header floats at elevation 3
  (shadow replaces its bottom border); dialogs/menus keep elevation 5/4 with
  slightly softer scrims (`slate-900/60`). Zero-consumer tokens removed
  (`brand-gold`, `input-border-hover`, `shadow-overlay` alias).
- **Radii:** badges step down to the small-chip radius; controls 8, containers
  12, sheets 16 (unchanged families, now applied consistently).
- Typography, iconography (Lucide single family) and spacing scales carry
  over unchanged from 11.13 — refinement, not replacement. No global dark
  mode (scoped dark variants preserved); full mobile pass remains 13.11.

## Phase 13.4 revision (shell & navigation conventions)

- **Workspace composition:** gray-100 canvas → gray-50 navigation →
  white content; sticky header floats at elevation 3. One scroll owner
  (`.app-shell-scroll`); per-pathname scroll positions are kept in memory
  only and restored on Back/Forward (POP) for every route.
- **Sidebar:** persisted width + collapsed preference (localStorage,
  non-sensitive) with the Phase 13.3 shared-pill active indicator scoped
  per sidebar instance; `Cmd/Ctrl+\` toggles collapse. Footer shows role,
  not email. Resizing already existed and is retained unchanged.
- **Header:** pages own title/breadcrumbs/actions via `useShellHeader`;
  config resets on unmount so stale actions never leak across routes.
  Patient record/edit use `Patients › {name}` breadcrumbs. `Cmd/Ctrl+K`
  opens the palette; nav hover/focus prefetches route chunks (intent only,
  never patient data).
- **State preservation:** calendar view mode persists (localStorage);
  calendar cursor date persists per signed-in user in sessionStorage;
  patient search stays in the URL (`?q=`) as before. No clinical data in
  any storage; query caches remain in-memory and session-isolated.
- **Mobile:** bottom navigation shares the selection pill motion; patient
  routes hide it to protect sticky save actions; drawer drag-to-close from
  13.3 is retained with focus trap and safe-area padding unchanged.
- **Accessibility:** skip-to-content link first in the shell; single
  route-fade owner (AppShell's built-in, `motion-safe:` gated) — the
  duplicate 13.3 wrapper was removed.

## Phase 13.3 revision (motion system)

- **Stack:** CSS transitions/keyframes still own color, opacity, press and
  focus feedback (tokens `--motion-*`, `--ease-out`). **Motion**
  (`motion/react`) owns spatial animation only: springs, shared-element
  layout, drag, count-up. No second animation engine; no GSAP/React-Spring.
- **Springs (`src/shared/lib/motion.ts`):** responsive (550/32) for selection
  pills, layout (380/34) for repositioning, gesture (320/30) for drag release.
  No bounce on clinical surfaces; exits faster than entrances.
- **Shared indicators:** sidebar active-route pill and ToggleGroup segmented
  pill animate as one persistent object via scoped `layoutId`
  (`LayoutGroup` per instance; sidebar pill scoped by the existing per-sidebar
  `pillId`). Content paints immediately — animation never gates it.
- **Route transitions:** 160ms opacity/y fade keyed by pathname; the previous
  page unmounts immediately (no exit retention of clinical content).
- **Drawer:** mobile nav panel springs in and supports drag-to-close
  (−72px or −0.4px/ms velocity) with elastic resistance; Escape/scrim/focus
  trap unchanged. Vaul was not adopted — the existing focus-trapped drawer
  plus Motion drag covers the gesture without replacing accessible behavior.
- **Numbers:** dashboard figures count up on change (operational metrics
  only, never identity values); settled value exposed via `aria-label`.
- **Reduced motion:** `MotionConfig reducedMotion="user"` disables transform
  and layout animation while opacity feedback remains; the global CSS guard
  caps transitions at 60ms. Count-ups render the final value instantly.

## Phase 13.4.1 revision (core workspace composition)

- **Header:** structural separation is a hairline border only — no shadow
  (the 13.2 elevation-3 header shadow was traced as the source of the heavy
  diffuse band and removed at the shared shell source).
- **Directory:** ~52px rows; identity cell (name + OP) is the anchor;
  demographics render compactly on one line — calculated age plain
  ("34 yrs · M"), historical age marked "(rec)" with the full label in
  `title`. Last-visit/next-appointment come from two batch queries.
  Section headings are sentence-case semibold, not tracked uppercase.
- **Record:** clinical-first composition (next/last/active-treatment
  operational strip, visit timeline, active treatments first); demographics
  are supporting rail content. Past-due scheduled appointments are labelled,
  never silently restated.
- **Dashboard:** one authoritative next-appointment presentation (hero band);
  hourly track only at busy volumes (≥3 appointments); empty administrative
  surfaces (awaiting access) render only when actionable; schedule heights
  are content-driven (no equal-height stretching).

## Phase 13.6 revision (clinical workflow reorientation)

- **Workspace responsibilities:** Today manages the doctor's day, the patient
  record manages longitudinal history, the consultation documents the current
  encounter, Calendar manages future commitments. Appointments (when),
  visits (what happened) and treatments (ongoing course) remain distinct.
- **Today (`/today`; `/overview` alias):** no metric strips, duplicate
  next-appointment banners, progress meters or week strips. One dominant
  today's-appointments list with a contextual primary action per row
  (Start visit / Record visit / View visit); completed rows stay listed.
  Needs-attention renders only from real actionable data. Upcoming is a
  compact date-grouped list; recents are session-only accessed patients.
- **Consultation:** one shared dialog hosted from Today, Calendar, the
  patient record and the palette. Patient identity, medical alerts and
  active-treatment context stay visible while documenting; walk-ins never
  invent an appointment; Save and book follow-up delegates booking to the
  existing appointment dialog. Finalized records are server-confirmed.
- **Calendar details:** lifecycle actions follow status (scheduled → start
  visit / reschedule / complete-without-visit / no-show / cancel; completed
  → record or view visit + follow-up; cancelled → book again). Invitation
  copy stays truthful and never claims guaranteed delivery.

## Phase 13.6.1 revision (Today workspace composition)

- **Canvas & grouping:** Today composes on the grey application canvas in a
  max-w-6xl column — restrained white panels (border + elev-1), never a
  full-bleed white stack. Four regions: daily context (22px date heading,
  secondary updated/refresh), Quick Actions, clinical workspace, supporting
  panels. Panels size to content; no equal-height stretching.
- **Quick Actions:** one compact panel; inner column ≤760px. Search is a
  white h-12 control with strong placeholder contrast and a shortcut chip;
  New Patient / New Appointment are h-14 aligned controls (primary at
  elev-1, not elev-2). Search is the most recognizable interactive element.
- **Needs attention:** superseded — the section was removed; unresolved
  work surfaces contextually instead (Next Up past-due state, calendar
  blocks, and the selected-appointment action bar).
- **Today's schedule:** a single-row, time-proportional day calendar
  (clinic hours, lanes only on overlap, now-line) under a Next Up banner
  (past-due → now → next priority, with its contextual primary action).
  Selecting a block reveals the detail/action bar (status chip, one
  state-driven primary action — Start visit / Resolve / View appointment /
  Record visit / View visit / Book again — overflow menu for secondary
  actions). The workspace is full-width; Quick Actions carries a third
  action, Record Walk-in Visit (patient picker → walk-in consultation).
- **Supporting panels:** Upcoming Appointments (date-grouped) and Recent
  Patients (session-accessed first; registered patients only as a labelled
  fallback) at natural heights.
- **Headings:** sentence-case 17px semibold via typography alone — the
  decorative accent rule above section headings is removed.

## Pass II revision (authentication experience, D3 Motion direction)

The authentication surface (sign-in, request access, invitation
acceptance, recovery, restricted states) shares one shell:
`src/features/auth/components/AuthShell.tsx` + `AuthBrandPanel.tsx`.

- **Layout:** desktop split-screen (~45% brand panel / 55% form column,
  form ~440px, no enclosing card); mobile gets a compact branded header
  and full-width form — never a squashed desktop composition. The brand
  panel mounts once in the shell and persists across auth-mode
  transitions; only form content changes.
- **Colour:** single Royal Signal Blue accent
  (`--color-primary` #2563EB family, unchanged tokens). Brand panel uses
  `--color-auth-panel` (deep blue ink in light mode, neutral near-black
  in dark). Neutral surfaces stay on the existing semantic ladder — the
  D3 reference values were integrated into those tokens, not layered as
  a competing theme. Semantic colours remain status-only.
- **Ambient composition:** transform-only drift (`animate-auth-drift`,
  26s alternate), fine grid texture with radial mask, concentric arcs,
  and a synthetic "today schedule" card whose selection pill glides on
  the `soft` spring and cycles every 2.6s. All decorative layers are
  `aria-hidden` + `pointer-events-none`, pause when the document is
  hidden, simplify on mobile (drift disabled below `lg`), and render
  statically under reduced motion. No clinical data is ever fetched or
  shown; labels are synthetic.
- **Springs:** `src/shared/lib/spring.ts` — an independent typed
  integrator (semi-implicit Euler, 120Hz sub-stepping, dt clamped for
  background tabs, per-instance preset copies). The supplied
  d3motion-pro runtime carries no licence file, so no code was copied;
  preset stiffness/damping values follow its documented table
  (follow 900/50, settle 280/22, soft 260/24, lead 620/36, trail 190/19,
  pop 520/16, fade 420/32). Existing motion/react springs remain for
  workspace layout animation; the two systems do not compete (auth
  micro-interactions use this module, workspace uses motion/react).
- **Micro-interactions adopted:** dual-edge spring pill on the invite
  mode switch (lead/trail), password-strength segmented meter with
  drawn SVG rule checks (advisory only; policy stays ≥8 + match),
  drawn-check success mark with pop settle, crossfaded button states
  via existing primitives. Not adopted (deliberately): magnetic
  buttons, goo filters, particles, OTP inputs (no OTP backend), video
  export hooks.
- **Radii:** concentric rule `inner = max(4, outer − padding)` applied
  in the brand composition (28px card / 18px rows); existing token
  scale unchanged elsewhere.
- **Accessibility/motion:** springs snap under app or OS reduced-motion;
  ambient drift pauses when hidden; touch targets ≥44px and 16px inputs
  on mobile auth (existing primitives); decorative content never takes
  focus. Verified in Ardia at 320/390/1440 in light+dark, plus the full
  invitation onboarding E2E on the isolated stack.
