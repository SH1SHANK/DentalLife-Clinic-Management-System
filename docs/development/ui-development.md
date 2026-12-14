# UI development

The design system source of truth is [DESIGN.md](../../DESIGN.md) (tokens,
rules, evidence journal) with phase history in
[`docs/archive/design-history.md`](../archive/design-history.md). This
page is the practical usage guide.

## Layering

- `src/shared/ui/primitives/` — Radix-based atoms (Button, Input, Dialog,
  Select, Field, …). Feature code imports these; primitives never import
  features or shell.
- `src/shared/ui/composites/` — composed patterns (ConfirmDialog, Menu,
  Popover, EmptyState, LoadingState, ErrorPage, ContextualTip,
  CopyFeedbackButton, form sections).
- `src/shared/ui/shell/` — application chrome (sidebar, header, drawers).
- Feature `components/` — domain UI composed from the above.

## Choosing a component

| Need | Use |
| --- | --- |
| Button/input/select/checkbox | Primitives (variants exist for a reason — check `button.tsx` before inventing classes) |
| Confirmation for destructive actions | `ConfirmDialog` |
| Loading | `LoadingState` (contextual label; delayed display built in) or `Skeleton` for structured placeholders |
| Empty list/section | `EmptyState` (compact in-page, full for views) |
| Inline failure | `ErrorState variant="inline"` or field errors via `FieldError` |
| Full-page failure | `ErrorPage` + `DiagnosticDetails` (via boundaries) |
| Copy to clipboard with feedback | `CopyFeedbackButton` |
| Rotating hint/tip | `ContextualTip` / catalogue in `shared/lib/messages.ts` |
| Password creation | `PasswordStrengthMeter` (never on sign-in) |

## Tokens and themes

Semantic tokens (`--color-*`, `--shell-*`) live in
`src/shared/styles/index.css` + `shell.css`. Light/dark adapt via token
values; the user accent tints brand surfaces only — status colours
(danger/warning/teal/success) are accent-independent by design.
The patient-form scope (`.patient-form-scope`) raises text/control sizes
for chairside use without a separate palette.

## Motion

Springs come from `src/shared/lib/spring.ts` (per-instance preset copies —
`settle` for landings, `pop` for icon/badge feedback, `soft` for panels)
or the Motion library for layout transitions. Rules:

- Crossfade state swaps; never hard-swap text/icons at a threshold.
- Compositor-friendly properties only (transform/opacity); no
  layout-thrashing animation loops in clinical workflows.
- `motion-reduce:` variants or the reduced-motion media query must make
  every animation instant or absent.
- Ambient/background motion pauses when the document is hidden and must
  clean up animation frames/timers on unmount.

## Adding UI without parallel systems

Before adding a component, grep `src/shared/ui` for the concept. If a
variant is missing, extend the primitive (new variant in its cva) rather
than hand-copying classes into a feature. Raw `<button>`/`<input>` are
reserved for list rows, sort headers, and file inputs where primitives
genuinely don't fit — and should still use token classes.
