---
name: DentalLife
description: Clinic records and scheduling for one dental practice, surfaced as an evidence journal.
colors:
  primary: "#2a77a3"
  primary-hover: "#226287"
  primary-soft: "#e8f3fa"
  secondary-pink: "#c94b86"
  tertiary-plum: "#603b75"
  success: "#2f855a"
  warning: "#c97a16"
  danger: "#c53030"
  background: "#f6f8fa"
  surface: "#ffffff"
  surface-low: "#eef2f6"
  surface-high: "#e3e8ee"
  divider: "#e7ecf2"
  text: "#272d35"
  text-muted: "#5c6572"
  outline: "#7b8491"
  outline-light: "#dce2ea"
  form-accent: "#a50058"
  form-accent-hover: "#790041"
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
  md: "6px"
  lg: "10px"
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
Colors: primary: primary #2a77a3; secondary: secondary-pink #c94b86; tertiary: tertiary-plum #603b75; neutral: success #2f855a; primary: primary-hover #226287; primary: primary-soft #e8f3fa (+8 more in the sidecar)
Fonts: Outfit Variable (display, headline); Manrope Variable (body, label)
Spacing: xs 4px, sm 12px, md 24px, lg 40px, xl 64px
Radius: sm 3px, md 6px, lg 10px, xl 14px, pill 9999px
North Star: "The Evidence Journal"
Rules:
- The One Accent Rule. Blue marks action and currency, and may tint one functional band per screen (masthead or day track); data graphics may use the status inks.
- The Form Register Rule. Inside the patient form, pink (#a50058) replaces blue as the action ink; no other surface borrows it.
- The Ranked Figures Rule. Numbers that lead a region are set in one shared field and differ by size and weight, never by equal cards.
- The Kicker Rule. Section labels are small-caps tracked labels; a kicker never sits above the page title.
- The Flat-By-Default Rule. If a surface is part of the page, it has a border and no shadow.
- The No-Halo Rule. No zero-offset colored glow, no inset bevel, no gradient fill on controls.
Elevation:
- Overlay: 0 0 0 1px rgb(39 45 53 / 0.1), 0 10px 28px -14px rgb(39 45 53 / 0.28)
- Focus: 0 0 0 0.22rem rgb(57 141 187 / 0.22)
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
- Do keep the patient form's pink register (44px controls, 16px+ text) intact inside this world.
- Do use tabular numerals for times, counts, OP numbers, and phone numbers.
## Shared UI Architecture

- `src/shared/styles/index.css` + `src/shared/styles/shell.css`: Semantic `--shell-*` and `.app-shell` / `.app-shell-layer` / `.app-shell-scroll` tokens (clinical blue default; `.patient-form-scope` pink register).
- `src/shared/ui/primitives/`: 24 Radix/Tailwind UI primitives, including the canonical `Button` (`default`, `primary`, `secondary`, `muted`, `destructive`, `danger`, `outline`, `ghost`, `link`).
- `src/shared/ui/composites/`: Reusable interactive composites (`ConfirmDialog`, `FilterMenu`, `HoverHighlightList`, `Menu*`, `Popover*`).
- `src/shared/ui/shell/`: Modular application shell (`AppShell`, `DesktopSidebar`, `MobileDrawer`, `ShellHeader`, `ShellTabs`, `shell-context`).
- `src/app/layout/ShellLayout.tsx`: Application-specific navigation and route adapter.
