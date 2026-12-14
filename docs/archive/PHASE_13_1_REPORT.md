# Phase 12.2 (compatibility) + 13.1 Report — Integration finding & primitive engineering

## Phase 12.2.4 — Deployed frontend compatibility (verified, blocking)

The deployed frontend at `https://dentallife-hospital-management-system.pages.dev`
is the **pre-Phase-12 build** (its home copy still advertises "Google Calendar
synchronization"). Verified live via Ardia with the super-admin account:

- Sign-in POST to Auth succeeds (200).
- The old build then calls `POST /rest/v1/rpc/current_clinic_access` → **404**
  (RPC removed in Phase 12).
- Result: fail-closed "We couldn't verify your access" screen. **The deployed
  frontend is incompatible with the simplified backend** — no clinical access
  is granted, but the workspace is unusable from that origin.

No production infrastructure was changed in this check (sign-in/sign-out only).
**A coordinated deployment of the current frontend is required before the
Pages origin can be used again** — see cutover list below. Local development
against `localhost:5173` is unaffected and fully functional.

## Phase 12.2.1 — Fixed Google credentials: evaluated, not implemented

Replacing dynamic OAuth connection management with a fixed refresh token in
backend secrets would drop `internal.google_calendar_connections` +
`internal.google_calendar_oauth_states` (11 → 9 tables) and the
`google-calendar-callback` function (4 → 3). It was **not** implemented here
because: (a) no calendar is currently connected, so there is no existing
refresh token to migrate; (b) minting one requires the operator's Google
OAuth consent; (c) dropping the tables is a production schema change that
needs the same approval as deployment. Decision needed from the operator:
provide a one-time OAuth authorization (operator-driven) and approve the
table/function retirement, or keep the current connect/disconnect UX.

## Phase 12.2.2 / 12.2.3 — status

- R2: private bucket, lifecycle (staging 1d / multipart 7d), secrets set,
  CORS for dev origins — done in Phase 12/12.1. Remaining: add the
  production origin at deploy time.
- Auth config drift: local `config.jsonc` diverges from remote
  (`enable_signup`, site URL, Google provider, MFA, secure password change).
  Deliberately **not** pushed (would regress remote settings). Sync from
  remote as the source of truth. (Leaked-password protection was dropped
  from the plan in Phase 12.2: it requires a paid tier.)

## Phase 13.1 — UI primitive engineering (implemented, commit `daf70db`)

The Tremor primitives hardcoded Tailwind blue/gray/red palettes that diverge
from the DentalLife tokens established in Phase 11 (e.g. `blue-600` vs
clinical `#256d99`). This batch tokenizes light-mode classes to the semantic
system — no component-library migration, no new dependencies:

- **Button:** primary ramp (`primary` → hover → active) at elevation 2,
  depressing to elevation 1 + scale .99 on press; secondary/muted/ghost on
  surface tokens; focus ring on `primary/30`; motion-token durations.
- **Input / Textarea / Select trigger:** recessed `--color-input-bg` field
  tint (new named token), `border-border-standard`, hover `border-strong`,
  focus brightens to surface with primary border/ring, danger invalid state,
  elevation-recessed shadow.
- **Select content/items:** surface + `border-subtle` + elevation 4;
  hover/focus `hover-subtle`, checked in `primary-hover`.
- **Checkbox / RadioGroup:** primary checked state, `motion-select` (160ms)
  indicator fade/zoom, token rings and focus.
- **Badge:** all variants mapped to semantic pairs (`primary-soft`,
  `success/warning/danger-soft`, status ink vars for appointment states).
- **Card / Table / page-layout:** surface/border/text tokens, selected-row
  `primary-soft`.
- **Dialog:** container radius, elevation 5, entrance 220ms / exit 110ms
  (shared `--animate-hide` retimed), tokenized border/surface.
- **Progress/Skeleton:** neutral recessed tracks instead of tinted hex/accent.

Scoped `.dark` variants are preserved untouched (no global dark mode).
`typecheck` and `arch:check` pass. This lays the 13.2/13.3 foundation:
elevation/motion tokens now actually drive the primitives; the dedicated
depth/material pass (13.2) and spring-motion evaluation (13.3) remain ahead
— Phase 11.10–11.14 already shipped the tokens, so those phases are
application, not invention.

## Ardia inspection (actual)

- **Production origin:** home + login render; sign-in fails closed as above
  (definitive incompatibility evidence).
- **Local authenticated app:** overview (tokenized buttons/badges/cards),
  patient form (inputs/select/checkbox chips/buttons) verified visually;
  no console errors (one router-pop warning from external Ardia navigation,
  not app-initiated). Screenshots: `phase13-overview.png`,
  `phase13-patient-form.png` (temp dir).

## Remaining limitations / blockers

- **Coordinated deployment required** (operator approval): deploy current
  frontend to Pages, add prod origin to R2 CORS, verify sign-in on prod.
- Fixed Google credentials decision (12.2.1) needs operator OAuth + approval.
- Auth config sync (operator/dashboard). Leaked-password protection dropped: paid-tier feature, project is on the free tier.
- Full 13.2 depth/material and 13.3 spring-motion passes; 13.4+ shell,
  command palette, dashboard/calendar/patient polish not yet started.
- No tests run (phase rules); verification is typecheck + arch + Ardia.

## Commit

Implementation: `daf70db` on `feat/post-phase-11-work`
("feat(phase13.1): tokenize UI primitives to DentalLife semantic system");
this report follows. Not merged, not deployed.
