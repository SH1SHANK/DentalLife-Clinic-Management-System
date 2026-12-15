# Appointments & calendar

## Purpose

The clinic's schedule, owned by PostgreSQL: no double-bookings, no
out-of-hours accidents, and Google Calendar kept informed without ever
becoming the source of truth.

## User workflow

- **Calendar** (`/calendar`): day/week/month/agenda views, status filters,
  search within the visible period, click-to-book empty slots.
- **Drag interactions** (day/week time grid only): drag a scheduled,
  not-yet-ended appointment with no linked visit to move it; drag its
  top/bottom edges to resize from start or end; drag across empty slots
  to create-select a range, which opens booking prefilled with that
  range. Hover actions and a context menu offer the same
  open/reschedule/cancel actions without dragging. Month-view pills
  are intentionally **not** draggable (see *Known limitations*).
- **Booking**: from the calendar, patient record, quick actions, or the
  command palette. Reschedule/cancel/reinstate from the appointment dialog.
- **Today** (`/today`): Next Up with one-click visit start; past-due
  appointments surface as needing attention.

## System behaviour

```mermaid
stateDiagram-v2
  [*] --> scheduled
  scheduled --> completed : complete_with_visit
  scheduled --> completed : transition (status only)
  scheduled --> no_show
  scheduled --> cancelled
  cancelled --> scheduled : reinstate
  no_show --> scheduled : reinstate
  completed --> [*]
```

Invariants enforced in the database (not just the UI): scheduled overlap
exclusion constraint, clinic-hours/working-days/slot alignment trigger,
terminal `completed` state, archived-patient booking ban. Writes go through
`save_appointment_tx` / `transition_appointment_status` with revision
checks; losers of a race get PT409 and reload.

Google invitations are one-way and best-effort: the `begin_google_invitation`
RPC conditionally claims the send, the Edge function dispatches through the
fixed clinic credential, and failures only mark invitation state — never
roll back the booking. See [Google Calendar](../GOOGLE_CALENDAR.md).

### Drag mechanics

Drag geometry lives in the pure, DOM-free helpers in
`components/calendar-drag.ts`; pointer lifecycle, the ghost preview,
and live-region announcements live in the TimeGrid component that owns
the scroll container. A drag activates after 4px of movement (touch
needs a 220ms hold, so a scroll is never mistaken for a move), snaps to
the clinic slot interval anchored at opening time, clamps inside clinic
hours, and auto-scrolls near the container edges. **Escape or
`pointercancel` cancels back to the origin with no commit** and the
activated click is suppressed, so a cancelled drag never opens the
appointment. The pointer capture used for dragging is not a
keyboard-drag system: the keyboard/switch alternative for rescheduling
is the appointment dialog (open the appointment, choose
Reschedule/Edit, set the new time), which every hover/context-menu
action also routes to.

On drop, the target range is validated before anything is saved:
cross-midnight, outside clinic hours, shorter than the minimum
duration, in the past, and overlap with another scheduled appointment
are all rejected with the specific reason; the database exclusion
constraint and clinic-hours trigger remain the authoritative backstop.
A drop already at the appointment's current range is a no-op (no save,
no invitation reset). An uncertain save outcome is reconciled by
re-reading the row and classified as at-target, at-origin, or
changed-elsewhere before the UI claims success or snap-back.

Saving a drag goes through the same `save_appointment_tx` path as the
dialog. When the appointment has a patient email and an invitation
state, the drop first asks for confirmation — **"Reschedule and notify
patient?"** — naming the old and new times; confirming reschedules and
sends the updated Google invitation through the normal best-effort
path above (a failed invitation never rolls back the reschedule).
Without an invitation to send, the drag commits directly. Completed,
cancelled, past-ended, and visit-linked appointments are not draggable;
past-due scheduled appointments go through the Resolve/edit flow.

### Known limitations

- **Month-view pill dragging is deferred.** Month pills would need a
  second drag system (the TimeGrid hook owns columns, ghost preview,
  and announcements); month remains click-to-open and drag in
  day/week. See the note in `calendar-drag.ts`.
- There is **no appointment audit log** beyond status/invitation fields
  on the row: who moved an appointment by drag is not separately
  recorded (visit amendments, by contrast, are append-only — see
  [visits & treatments](visits-treatments.md)).

## Permissions

`appointments.view` to read/book; status transitions re-checked in RPCs.
The Google connection itself is configured by admins in
Profile › Clinic Administration (status is read-only there; the credential
is a fixed backend secret).

## Failure handling

Overlap/clinic-hours violations return conflict errors with calm copy.
Invitation failures are recorded on the appointment (`invitation_error`)
and retryable from the calendar/Next Up actions. Timezone: everything is
stored as instants and rendered in `Asia/Kolkata`.

## Implementation references

- UI: `src/features/appointments/{pages/CalendarPage,components/}` (drag geometry in `components/calendar-drag.ts`), dashboard Next Up
- API: `src/features/appointments/api/appointments.ts`
- Edge: `google-calendar` (`status` / `invite`)
- RPCs: `save_appointment_tx`, `transition_appointment_status`, `begin_google_invitation`
