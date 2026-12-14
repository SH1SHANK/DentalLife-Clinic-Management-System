# Phase 13.6.1 Report — Today workspace visual refinement & interaction polish

Visual/composition refinement only. No workflow, data, or backend changes.

## Actual visual improvements

- **Canvas + panels:** the page no longer paints white edge-to-edge. Content
  sits on the existing grey canvas (`--color-surface-canvas`) in a
  max-w-6xl column; Quick Actions, the clinical workspace, Upcoming, and
  Recent Patients are restrained white surfaces (`border-border`,
  `--shadow-elev-1`) with natural, content-driven heights.
- **Daily context:** the date is now a 22px semibold heading with the
  remaining/completed summary beneath it; the updated timestamp + refresh
  are secondary text at the right. Appointment counts are no longer repeated
  in the schedule heading.
- **Quick Actions workspace:** compact panel, inner column capped at 760px.
  Search is now h-12 on white (no longer muted/disabled-looking) with
  stronger placeholder contrast, a `shadow-elev-1`, and a `⌘K`/`Ctrl+K`
  chip that opens the command palette. The two actions are h-14 with
  size-6 icons, 16px titles and 11px supporting text; New Patient drops
  from elev-2 to elev-1 shadow. Heights/widths align across the three controls.
- **Needs attention:** neutral white surface with a single 3px amber left
  edge and amber icon (no full-section warning tint), an explicit item
  count, compact rows (patient · issue · time), and quiet ghost resolution
  links so the section does not compete with the row's primary action.
  Still hidden entirely when nothing is actionable.
- **Today's appointments:** grouped with Needs attention into one clinical
  panel. Rows use intentional columns — 15px tabular start time with
  duration (`45 min`) as 11px metadata, identity capped at `24rem`
  (14px medium name, 11px OP, 13px reason, 11px invitation metadata),
  compact status chip, one state-driven primary action, and an overflow
  menu for secondary actions. Primary actions now follow state exactly:
  Start visit (now/next), **Resolve** (past-due), **View appointment**
  (future scheduled), Record visit (completed, undocumented), View visit
  (completed, documented), **Book again** (cancelled), Reschedule (no-show).
  Documented completions are de-emphasized (muted identity) but remain listed.
- **Supporting panels:** Upcoming Appointments and **Recent Patients** are
  independent panels at natural heights (no equal-height stretching).
  Recent Patients prioritizes session-accessed records (labelled
  "Accessed"); recently registered patients appear only as a clearly
  labelled fallback when no session history exists, with an "All patients"
  link to the directory.
- **Typography:** decorative accent rules removed from `SectionHeading`
  (Dashboard-only component); sentence-case 17px semibold section headings,
  22px daily heading, 14px patient names, 13px supporting text, 11px
  metadata — using existing tokens, no new fonts.

## Removed implementations

- `accent` prop/rendering in `SectionHeading` and all Dashboard usages.
- Unused `DayTrack` and `Figure` dashboard components (traced: no consumers
  after earlier phases) and their index exports.
- Full-width white section stack, duplicate count in schedule heading,
  "Recently Added" mixed labelling, and the muted search surface.

## Interaction notes

- Existing Motion/button primitives carry hover/press feedback; no new
  animations, entrances, or layout-property animation were added.
  Resolving an item refetches the snapshot (server-confirmed) and the panel
  reorganizes naturally; no optimistic clinical state is presented as settled.
- Overflow menus use the existing shared `Menu` composite with ≥40px items.

## Ardia inspection findings & corrections

- First pass: search icon was painted beneath the input's background
  (absolute icon vs `relative` input) — fixed with `z-10`, verified by crop.
- Verified live: hero composition, search dropdown (`Ravi` → correct
  result), Needs attention for the one undocumented completion, tight
  appointment row with duration + overflow menu (View patient / Open in
  Calendar / Book follow-up), naturally sized Upcoming vs Recent panels,
  and the labelled "Recently registered" fallback state.
- No clinical records were created or mutated during inspection.

## Remaining limitations

- Mobile/tablet viewport screenshots remain unavailable in this Ardia
  build; responsive behaviour follows the existing stacked/flex-wrap
  patterns (panels stack, actions wrap full-width reachable) but was not
  visually exercised at 360px/834px.
- Appointment volume is currently one row; row density at high volume was
  reasoned from the column system, not observed with many appointments.
- Not deployed (per directive — deployment requires explicit authorization).

## Follow-up direction — calendar row, full width, walk-in action

Per operator direction after 13.6.1 inspection:

- **Needs Attention section removed** from Today (unresolved work now
  surfaces via Next Up's past-due state, calendar blocks, and the
  selected-appointment action bar — including Record visit for completed
  undocumented appointments, reachable by default selection).
- **Today's appointments list replaced with a single-row day calendar:**
  time-proportional blocks across clinic hours (9 AM–8 PM) with hour
  gridlines/labels, overlap lanes, a now-line, status colours + legend,
  a **Next Up** banner above it (priority: past-due → now → next, with the
  contextual primary action), and a selected-appointment detail bar with
  status, invitation state, primary action, and overflow menu.
- **Full width:** the max-w-6xl column and 760px hero cap were removed —
  search bar, all action buttons, panels, and the calendar stretch edge
  to edge within page padding.
- **Third primary action — Record Walk-in Visit:** opens a patient picker
  (bounded live search incl. phone/email/medical alerts) and then the
  walk-in consultation for the selected existing patient. No appointment
  is invented.

Verification note: the picker opening was confirmed in Ardia; its
selection/save steps were not exercised because the shared Ardia session
tab was taken over by concurrent manual use mid-inspection (another tab
holds unsaved form work and was left untouched). The Next Up banner was
not visually exercised either — today's only appointment is already
completed, so the banner correctly renders its empty state; its logic
mirrors the previously verified hero. Typecheck + arch check pass.

## Follow-up 2 — Patient form full width, calendar dates, free-form OP

Per operator direction from form screenshots:

- **Form background/full width:** the patient form's centered max-w-5xl
  column (with its one-third description gutter) left large empty margins.
  Sections now render as full-width white panels on the canvas
  (border + elev-1), the header band and sticky section nav span full
  width, and `FormSection` uses a fixed 300px description column so inputs
  take the remaining width.
- **Tremor Calendar dates:** `DateInputWithPicker` rewritten on the
  Calendar primitive + Popover (controlled month so historical DOBs open
  on the right month, min/max guards, clear-date action); used for
  registration date, date of birth, and treatment date. Native date inputs
  are gone from the form; values stay `YYYY-MM-DD`.
- **OP number:** the format-implying copy (`e.g. 2026-0418`) is removed —
  validation message is now "Enter the OP number." and the placeholder is
  `e.g. 1042`. The OP number remains a required free-form reference
  (1–40 chars, matching the existing DB constraint; no backend change).
  Existing formatted OP numbers are unaffected.

Verified in Ardia on a fresh tab (other session tabs untouched): full-width
panels, calendar popover rendering with selection updating the field
(14 → 20 Dec 2026), and the corrected OP error copy in both the summary
banner and the field.

## Follow-up 3 — Visit initiation & appointment association correction (blocking)

Root cause (traced in code): the patient record's past-appointment row
offered **Start visit**, which opened the consultation bound to that older
appointment while defaulting the encounter time to *now* — so today's
documentation silently completed/re-dated an earlier intended encounter.
Today's past-due "Resolve" likewise opened a bound consultation directly,
and Calendar offered Start visit for any scheduled date. The record header
action was already independent (`openVisit(null)`) but mislabelled.

Corrected modes everywhere (record, Today, Calendar, palette, registration
handoff — one shared consultation dialog, no new forms/tables):

- **Independent New visit** (patient-level): patient prefilled, encounter
  defaults to current clinic-local time, no appointment read or modified.
  An unresolved earlier appointment is shown as optional context with an
  explicit opt-in checkbox to associate (which completes it on save via
  the existing `create_visit` RPC). Save paths: independent →
  `create_visit` without appointment; explicitly associated →
  `create_visit` with that appointment id.
- **Appointment-based Start visit** (only from an explicit appointment —
  today's/next on record & Today, today's on Calendar): carries the exact
  appointment id, shows "Associated appointment …" separately from the
  editable **Encounter date & time** (defaults to now), completes via the
  existing transactional RPC.
- **Retrospective Record past visit** (completed undocumented or past-due
  via Resolve): banner states documentation is retrospective, encounter
  defaults to the scheduled date/time and stays editable; `visits.visited_at`
  (encounter) remains distinct from `created_at` (entered now). Completed
  appointments keep working via `create_visit`.
- **Resolve** (new shared `AppointmentResolveDialog`, appointments feature):
  Record past visit · Reschedule (existing booking dialog in edit mode) ·
  Complete without visit · Mark no-show · Cancel (confirm). Hosts apply
  status via the existing `transitionAppointmentStatus` (now exported from
  the feature index) and invalidate/refetch — no status is ever inferred
  from elapsed time, and no new statuses were introduced.
- **Record hierarchy:** New visit (only filled primary) · Book appointment
  (outline) · Edit patient (secondary, renamed from Edit record) · ⋯ (Archive).
- **Calendar:** past-due → Resolve primary (direct complete/no-show/cancel
  row hidden, options live in Resolve); today → Start visit; future →
  Reschedule/edit primary with Start visit secondary.
- **Today:** past-due primary (Next Up + detail bar) opens Resolve;
  walk-in quick action renamed **New Visit** ("no appointment is needed
  or changed"); palette current-patient command renamed **New visit**.

Persistence: no schema change. `create_visit` already enforces
patient↔appointment consistency, rejects cancelled/archived, and completes
a scheduled appointment only when explicitly passed; independent saves
touch no appointment rows. Dialogs remain disabled during save (no
duplicate submissions), errors stay in-dialog without losing text, and
finalized records remain server-confirmed/amendable.

Ardia (fresh tab; pre-existing session tabs untouched): record hierarchy
with the Dec 12 past-due appointment now showing **Resolve**; New visit
dialog independent with today's encounter default, medical alerts, active
RCT treatment, unresolved-appointment notice + unchecked opt-in; Resolve
dialog with all five options; Record past visit opening retrospective
mode with encounter prefilled 12 Dec 09:30. All dialogs cancelled — no
clinical rows created or modified. Calendar's past-due branch shares the
same dialog and was not separately exercised (Dec 12 falls outside the
visible week); Today has no past-due appointment today to exercise its
Resolve entry visually.

## Commit

Implementation: `f75b4aa` ("style(phase13.6.1): Today workspace visual
refinement") on `feat/post-phase-11-work`; this report + DESIGN.md +
roadmap follow in the next commit. Not merged, not deployed.
