# Phase 11.12 — Tactile Controls and Spatial Interaction

Branch: `codex/phase-11-product-experience` (PR #9). No new dependencies;
no animation frameworks. Native CSS transitions + existing Radix behavior.

## 1. Interaction audit (before-state, recorded)

Recordings + frame sampling in `docs/phase-11/interact-before-11.12.txt`
and `interact-before/video/` (same flows re-recorded after). Headless
Chromium frame stats (median/p95 frame delta, long tasks) were clean
before and after (16.7ms median, 0 long tasks; one measurement window is
invalidated by a full navigation and reported as such). Findings:

- **Buttons:** single uniform `active:scale-[0.985]` for every variant —
  primary, ghost, and icon buttons compressed identically, and elevation
  never changed on press (primary shadow was static-elevated but did not
  depress). Press duration equalled release duration.
- **Inputs:** focus added a ring but the well surface stayed identical —
  focus felt administrative, not physical.
- **Selection controls:** checkbox/radio indicators already animated; the
  toggle-group (calendar views, segmented controls) had *no* press
  feedback at all.
- **Overlays:** Radix origins/zoom/slide were already coherent (menus
  `origin-[--radix-*]` + side slides, dialogs zoom+fade, sheets slide from
  bottom) — verified, kept.
- **Sidebar nav items** already had scale press + an active indicator bar;
  **mobile bottom nav** had color-only feedback.
- **Dropzone:** drag state changed border/background but caught no shadow
  lift; **calendar day cells** already had `active:scale-95`.
- Haptics were already semantic, rate-limited (60ms), preference-gated,
  and capability-aware — audited, no changes needed.

## 2. Applied principles (selective)

Physical press (compression + elevation drop on primary/secondary),
spatial origin (existing Radix transform origins retained), object
constancy (no layout geometry changes anywhere; transforms only),
interruptibility (CSS transitions retarget from current value; Radix
overlay state machines), frequency restraint (press feedback is ~70ms
in / 150ms out; frequently used toggles/nav get the lightest treatment),
feedforward (focus brightens the well before typing), Doherty threshold
(acknowledgment is paint-only, no JS timers or artificial waits).
Not applied: squash-and-stretch cartooning, anticipation, shared-element
route transitions (navigation must stay instant and focus-stable), and
gesture dismissal (see §5).

## 3. Semantic interaction-state & motion specification

Tokens (`--motion-*`): `--motion-ack` 70ms (press-in + instant ack),
`--motion-press` 150ms (release), `--motion-hover` 120ms,
`--motion-select` 160ms (checkbox/radio indicators), `--motion-menu`
160ms / exit 80ms, `--motion-dialog` 220ms / exit 110ms, `--motion-route`
160ms, `--motion-instant` 60ms. Exits remain ~50% of entrances. Easings:
`--ease-out` cubic-bezier(0.16,1,0.3,1) for entrances/releases,
`--ease-standard` for state color, `--ease-exit` for exits.

| State | Material | Elevation | Transform | Duration |
| --- | --- | --- | --- | --- |
| Resting | variant surface | elev-2 primary / elev-1 secondary / recessed fields | none | — |
| Hovered | surface darkens/brightens | unchanged | none | 120ms |
| Focus-visible | ring + border | unchanged | none | instant ring |
| Pressed | surface darkens or well deepens | primary→elev-1, secondary→recessed | scale .99 (buttons), .97 (icons/toggles), .95 (day cells) | 70ms in |
| Released | back to rest | restores | scale back | 150ms out |
| Selected | soft-blue surface + label/icon | unchanged | indicator zoom 160ms | 160ms |
| Loading | spinner swaps label, geometry fixed | rest | none | — |
| Disabled | muted surface | none | none (pointer-events off) | — |

## 4. Primitive-by-primitive mapping

- **Buttons:** press-in 70ms (`active:duration-[var(--motion-ack)]`),
  release 150ms. Primary depresses elev-2→elev-1 + scale .99; secondary/
  muted sink to the recessed shadow + scale .99; outline/ghost tonal press
  + .99; link unscaled; icon sizes .94. `asChild`/Slot behavior unchanged
  (loading spinner logic untouched), dimensions stable, duplicate-submit
  guards unchanged.
- **Inputs/Textarea/Select trigger:** focus brightens the well to the
  workspace surface (`focus-visible:bg-surface`) under the existing ring —
  material acknowledgement with zero geometry movement.
- **Checkbox/Radio:** indicator zoom now uses `--motion-select` (160ms).
- **ToggleGroup:** items gained press scale (.97, 70ms in / 150ms out).
  Segmented-control FLIP evaluation: the shell tabs already use a moving
  highlight pill (HoverHighlight); calendar view toggles are switched
  constantly, so §2 frequency restraint applies — instant surface change
  plus press feedback, no travelling pill (recorded decision).
- **Calendar:** day-cell press already existed (scale-95); view toggles now
  press-feedback; dialog and status flows unchanged (provisional states
  from 11.9 untouched).
- **Navigation:** sidebar already had press/active-bar (kept); mobile
  bottom nav gained .97 press with the faster ack duration.
- **Menus/popovers/selects:** Radix origin-aware zoom/slide retained;
  menu items already scale .97 on press.
- **Dialogs/sheets:** zoom/fade + bottom-anchored sheets retained; exits
  ~50% durations retained; scrim consistent 45%.
- **Toasts:** Sonner entrances retained (elev-6 since 11.10).
- **Dropzone:** drag-active now also lifts elev-1 with a 120ms material
  transition; accepted-file feedback unchanged (actual progress only).
- **Patient rows:** hover surface kept; no scale on large rows (readability).

## 5. Gestures & dependency decisions (§10/§18)

Evaluated Vaul and @use-gesture/react for swipe-to-dismiss on bottom
sheets. **Deferred, deliberately:** sheets are Radix Dialogs today with
fully accessible non-gesture alternatives (close button, Escape, scrim,
focus trap); a Vaul migration scoped to the sheet variant would mean two
dialog systems with different focus/scroll semantics for an enhancement
that frequent clinical users often trigger accidentally. Native pointer
handling for scrollable sheet content (drag-vs-scroll disambiguation,
rubber-banding, velocity dismissal, pointercancel) is exactly the fragile
surface §10 warns about. Revisit criteria: sheet count grows, or mobile
field-usage (installed PWA) shows dismissal friction in real use — the
current Escape/close affordances are one tap and keep unsaved-form
safety obvious. No Motion/GSAP/spring engines introduced; no custom
gesture code added.

## 6. Recordings, reduced motion & accessibility

Before/after recordings: `docs/phase-11/interact-{before,after}/video/`
(nav clicks, dialog open/close, view toggles, menu, palette), plus a
reduced-motion recording (`interact-after/reduced-video/`). Verified
under `prefers-reduced-motion: reduce`: computed transition-duration on
primary buttons collapses to 0.06s and animation-duration to ~0 (global
rule), scale transforms are neutralized by `motion-reduce:` utilities,
and the appointment dialog still opens/functions fully
(`interact-after/reduced-motion-dialog.png`). Keyboard paths, focus
rings, touch targets (coarse-pointer ≥44px), and haptics semantics are
unchanged; no state is communicated by motion alone.

## 7. Performance measurements

Frame sampling (headless Chromium, rAF deltas): nav clicks, dialog
close, view toggle, menu, palette all median 16.7ms / p95 ≈16.8ms with
0 long tasks and 0 frames >32ms in both before and after runs (the
dialog-open window is invalidated by an in-probe full navigation and is
reported as such rather than claimed). All new motion is transform/
opacity/box-shadow transitions on small controls; no layout properties,
no blur, no `will-change`, no JS animation loops. Bundle: entry JS
613,765 B raw / 188,232 B gzip (11.11: 613,365 / 188,168 — class-string
changes only, functionally unchanged), CSS +~1.6 KB raw of token/utility
additions.

## 8. Outstanding engineering resolutions (§21)

- **Optimistic rollback vs real QueryClient (done, `9712ece`):** reference
  identity fencing was *disproven* against a real QueryClient — structural
  sharing rebuilds/reuses objects on every write. Replaced with
  **generation-token ownership** (`StatusPatchTracker`): a rollback applies
  only while its operation still owns the appointment. Tests cover ABA
  sequences, repeated identical values, authoritative refetch mid-mutation,
  and account-switch cache-clear during pending (rollback cannot resurrect
  cleared data). Account-switch is additionally fenced by the 11.8 cache
  clear + identity-keyed queries.
- **HTTP-cache:** precise claim stands (11.11 §8); explicit `no-store`
  documented as a hosting-layer hardening option with feasibility notes —
  the app itself never caches API traffic.
- **Access-request retention:** 30-day terminal proposal remains pending
  operator approval; untouched.

## 9. Remaining limitations

- Swipe-to-dismiss deferred per §5 decision (revisit criteria stated).
- Frame data is headless-Chromium emulation; real-device frame times
  (especially low-end Android) remain for the 11.16 device pass.
- Haptics delivery is Android-Chromium only by platform reality; iOS
  remains visual-only (never simulated).
- Segmented-control travelling-pill evaluated and declined for the
  calendar toggles (frequency restraint); shell tabs keep their moving
  highlight.

Commits: `9712ece` (generation-fenced rollback), `214e3af` (tactile
system), `547c074` (report/recordings) + this SHA-recording commit.
Remote CI on PR #9 at `547c074`: all three jobs green.
