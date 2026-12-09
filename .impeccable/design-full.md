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

## Overview

**Creative North Star: "The Evidence Journal"**

DentalLife is one dentist's practice record, not a product catalogue. The interface is built to be read the way a clinician reads a chart: dated, ruled, measured, and current. Type does the ranking, hairlines do the separating, and the palette stays quiet so status inks and the blue action color carry meaning. It is a working desk, not a dashboard of tiles.

The world contributes four things and nothing more: type, palette, density, and one signature move — the measure field. Navigation, controls, tables, and dialogs remain the platform-standard components staff already know. Decoration is refused: no glass, no ambient glows, no icon tiles, no equal-card metric grids.

The tone is calm and exact. Blue-tinted paper neutrals hold everything; the blue ink is reserved for action and the current moment; status colors appear only where a real state exists. The patient form keeps its own pink register inside this world, a deliberate change of ink for the one surface where the doctor writes rather than reads.

**Key Characteristics:**
- Hairline rules and border-defined surfaces instead of shadows.
- Small-caps tracked kickers over every section; the heading carries the hierarchy.
- Tabular figures on a shared baseline; importance expressed by size, not by card chrome.
- One live "now" rule and a time gutter as the recurring signature.
- Blue ink for action and currency; status inks only for real states.

## Colors

A blue-led clinical palette on blue-tinted paper neutrals, with a pink writing register reserved for the patient form.

### Primary
- **Clinical Ink** (#2a77a3): primary actions, active navigation, links, the now-rule, and focused states. Hover deepens to **Ink Pressed** (#226287); **Ink Wash** (#e8f3fa) tints selection and soft accent fills.

### Secondary
- **Chart Pink** (#c94b86): carried from the brand, demoted to rare highlights outside the form.

### Tertiary
- **Record Plum** (#603b75): the brand panel on authentication screens and the form's section-label ink; never a page ground inside the app.

### Neutral
- **Paper** (#f6f8fa): the app ground behind every panel.
- **Sheet** (#ffffff): card and panel surfaces; all record content sits on sheet.
- **Rule** (#dce2ea): every border, divider, and table hairline.
- **Carbon** (#272d35): primary text.
- **Faded Ink** (#5c6572): secondary text, kickers, metadata, table headers.
- **Ledger Low** (#eef2f6) and **Ledger High** (#e3e8ee): hover fills, muted chips, and the sidebar tint (#eff5f9).
- **Status Inks**: scheduled #1d5779, completed #216142, cancelled #9b2222, no-show #444d57, each on its matching soft ground.

### Named Rules
**The One Accent Rule.** Blue marks what can be pressed or what is current. It never fills a surface larger than a control or an active row.
**The Form Register Rule.** Inside the patient form, pink (#a50058) replaces blue as the action ink; no other surface borrows it.

## Typography

**Display Font:** Outfit (variable), with system sans fallback
**Body Font:** Manrope (variable), with system sans fallback

**Character:** A geometric heading face over a humanist text face. Headings are tight and confident; body text is calm and slightly generous. The pairing is clinical without being sterile, and it never reaches for a serif to signal "editorial" — the editorial register comes from rhythm and rules, not from costume lettering.

### Hierarchy
- **Display** (700, 3rem desktop / 2rem mobile, 1.1, -0.015em): page titles and large figures.
- **Headline** (600, 1.0625rem, 1.3, -0.015em): section headings inside panels and cards.
- **Body** (400, 0.9375rem, 1.5): record text, descriptions, table cells; keep measures under ~75ch.
- **Body Large** (400–600, 1rem / 1.0625rem, 1.45): the patient form scope; controls and labels never drop below 16px there.
- **Label** (600, 0.6875rem, 1.25, 0.14em, uppercase): kickers, table heads, status chips, metadata keys.
- **Figure** (heading face, tabular numerals, -0.03em): counts and times; sizes step 2xl → 3xl → 4xl → 5xl by importance.

### Named Rules
**The Ranked Figures Rule.** Numbers that lead a region are set in one shared field and differ by size and weight, never by equal cards.
**The Kicker Rule.** Section labels are small-caps tracked labels; a kicker never sits above the page title.

## Layout

The shell is a docked left rail (240px default, resizable 180–420px, docks when its container reaches 42rem) beside one scrolling work area. Page gutters are 16px on mobile and 24px from `md` up. The overview splits 8/4 at `lg` into a schedule column and a queue rail; measure bands are one row of two, three, or five figures by width. Tables use a fixed first time gutter where time matters, and horizontal scroll (never clip) below `lg`. Forms stack single-column: identity, contact, clinical, at full usable width. Breakpoints: sm 640, md 768, lg 1024. Density is high but never cramped: tight groups sit inside sections separated by hairlines, and a section gets more space above its heading than below it.

## Elevation & Depth

The system is flat by default. Surfaces are defined by a 1px hairline border on sheet white; shadows are not used to lift cards, sections, or tables. Depth exists only where a layer floats above the page: menus and dialogs carry one soft, offset shadow with a hairline ring, and nothing else. The primary button is flat — no bevel, no colored halo. Tonal layering (paper ground, sheet panels, ledger-tint hovers) does the work shadows would otherwise fake.

### Shadow Vocabulary
- **Overlay** (`0 0 0 1px rgb(39 45 53 / 0.1), 0 10px 28px -14px rgb(39 45 53 / 0.28)`): menus, dropdowns, popovers only.
- **Focus** (`0 0 0 0.22rem rgb(57 141 187 / 0.22)`): reserved glow for focus emphasis where a ring is not enough.

### Named Rules
**The Flat-By-Default Rule.** If a surface is part of the page, it has a border and no shadow. Shadows belong to layers that float.
**The No-Halo Rule.** No zero-offset colored glow, no inset bevel, no gradient fill on controls.

## Shapes

Rectangles with a small, deliberate radius: 3px for chips and smallest marks, 6px for controls, 10px for cards and sections, 14px for overlays. Radii never approach pill except for true pills and avatars. Borders are 1px hairlines at Rule (#dce2ea); stronger outlines exist only for focus. There is no one-sided accent bar on cards, no notched corners, no clipping overlays; the rectangle plus the rule is the entire form language.

## Components

### Buttons
- **Shape:** 6px radius, flat fill or hairline outline, no shadow.
- **Primary:** Clinical Ink fill, white label, 32px tall (44px in the patient form and on mobile actions).
- **Hover / Focus:** background deepens to Ink Pressed; focus is a 2px ring in the accent color with 2px offset.
- **Secondary / Ghost:** sheet fill with hairline outline for secondary; text-only ghost for tertiary actions. Danger uses the danger ink as fill.
- **Sizes:** 30px small, 32px medium, 30px icon square; form and footer actions step to 44px.

### Chips
- **Style:** uppercase 11px label, 3px radius, soft status ground with the matching status ink; neutral chips use Ledger Low with Faded Ink.
- **State:** status chips are read-only indicators, never toggle surfaces.

### Cards / Containers
- **Corner Style:** 10px radius.
- **Background:** sheet white on the paper ground.
- **Shadow Strategy:** none; see Elevation.
- **Border:** 1px Rule hairline.
- **Internal Padding:** 16px in dense record panels, 24px in reading panels; no nested cards.

### Inputs / Fields
- **Style:** 1px Rule border, sheet fill, 6px radius; 36–40px default height, 44px and 16–17px text in the patient form.
- **Focus:** border shifts to Clinical Ink plus a 2px accent ring.
- **Error / Disabled:** destructive border and message beneath the field; disabled uses Ledger Low fill with Faded Ink.

### Navigation
A tinted rail (#eff5f9) with the brand lockup at top and grouped links beneath; active links take Clinical Ink text with an ink-wash ground and the section label is a tracked uppercase kicker. The header carries the page title, one primary action, and the search field; mobile collapses the rail into a drawer with a focus trap.

### Measure Figure (signature)
The shared figure field: a tracked kicker label, a tabular figure sized by rank (2xl–5xl), and one muted note line, all on a common baseline inside a hairline band. Links wrap the whole figure. This replaces stat-card grids everywhere a set of numbers leads a region.

### Time Gutter (signature)
Schedules and the overview set start and end times in a fixed left gutter with tabular numerals; the current appointment carries a live ink rule and a soft ink-wash row. Times are never pushed into prose.

## Do's and Don'ts

### Do:
- **Do** separate with 1px hairlines and whitespace before reaching for a container.
- **Do** set every leading number in the figure field, ranked by size on a shared baseline.
- **Do** use tracked uppercase kickers for section labels and table heads.
- **Do** keep all colors on the existing tokens; status inks only for real states.
- **Do** keep the patient form's pink register (44px controls, 16px+ text) intact inside this world.
- **Do** use tabular numerals for times, counts, OP numbers, and phone numbers.

### Don't:
- **Don't** put shadows on cards, sections, or tables; shadows belong to floating layers only.
- **Don't** build equal stat-card rows for metrics.
- **Don't** add icon tiles, glass/blur decoration, dot textures, or gradient fills.
- **Don't** introduce a serif or monospace face as a costume for "editorial".
- **Don't** place a kicker above a page title, or use one accent color as large background fields.
- **Don't** nest cards, or turn a table into ruled-paper decoration.
