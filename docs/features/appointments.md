# Appointments & calendar

## Purpose

The clinic's schedule, owned by PostgreSQL: no double-bookings, no
out-of-hours accidents, and Google Calendar kept informed without ever
becoming the source of truth.

## User workflow

- **Calendar** (`/calendar`): day/week/month/agenda views, status filters,
  search within the visible period, click-to-book empty slots.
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

- UI: `src/features/appointments/{pages/CalendarPage,components/}`, dashboard Next Up
- API: `src/features/appointments/api/appointments.ts`
- Edge: `google-calendar` (`status` / `invite`)
- RPCs: `save_appointment_tx`, `transition_appointment_status`, `begin_google_invitation`
