---
name: DentalLife
description: Clinic records and scheduling for one dental practice, surfaced as an evidence journal.
colors:
  primary: "#2563eb"
  primary-hover: "#1d4ed8"
  primary-active: "#1e40af"
  primary-soft: "#eff6ff"
  secondary-pink: "#db2777"
  tertiary-plum: "#7c3aed"
  success: "#059669"
  warning: "#d97706"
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
Colors: primary: blue-600 #2563eb (hover #1d4ed8); semantic status inks (success emerald, warning amber, danger red, category hues) — canonical values in `src/shared/styles/index.css`
Fonts: Outfit Variable (display, headline); Manrope Variable (body, label)
Spacing/radius: use the `--space-*`/`--radius-*` scales in `src/shared/styles/index.css` (single source; this spec defers to the stylesheet)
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
- Focus: 2px primary ring via `focus-visible:ring-2` — `ring-primary/20` (Input), `/30` (Button)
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


## History

Phase-by-phase revision narratives (11.1–13.6.1 and the Pass II
authentication revision) are archived in
[`docs/archive/design-history.md`](docs/archive/design-history.md).
Where they conflict with this document or the token source
(`src/shared/styles/index.css`), the code wins.
