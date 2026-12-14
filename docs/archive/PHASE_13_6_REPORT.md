# Phase 13.6–13.8 Report — Clinical workflow reorientation

Scope: **13.6 Daily Clinical Operations Workspace (Today)**, **13.7 Appointment
Lifecycle & Calendar Engineering**, and the consultation core of **13.8 Patient
Registration, Consultation & Treatment Workflows**. One coherent pass because
the consultation dialog is the shared entry point for all three.

## Product decision recorded

DentalLife is a clinical operating workspace, not an analytics dashboard.
Appointments (when), visits (what happened) and treatments (ongoing course)
stay separate entities; the consultation is the central workflow and
appointments are one of its entry points. No new appointment states, no
workflow tables, no background workers.

## 13.6 — Today workspace (`/today`, `/overview` kept as alias)

- Overview renamed to **Today** everywhere (sidebar, mobile nav, palette,
  guards, login/reset redirects). `/today` is canonical; `/overview` still
  resolves to the same page.
- Removed: metric strip (active/upcoming/registered counts, progress meter),
  separate Next-Up banner, DayTrack duplication, Week Ahead strip, and
  Recently registered.
- Header quick actions: **New patient / Find patient / Book appointment**
  (Find patient opens the command palette via a shell custom event).
- **Today's appointments** is the dominant surface: time range, patient +
  OP, reason, truthful invitation state, status, and one contextual primary
  action per row — Start visit (now/next/past-due), Record visit (completed
  without documentation), View visit (completed with documentation).
  Completed appointments stay listed all day.
- **Needs attention** renders only when actionable items exist: past-due
  scheduled, completed without documentation, failed invitations, pending
  access requests (capability-gated). Each item acts directly (Start/Record
  visit, Calendar retry, Team review). No obligations are invented.
- **Upcoming** is a compact date-grouped list (Calendar owns the week view).
- **Recently accessed** replaces Recently registered: session-scoped,
  in-memory recents registered by patient-record visits and palette
  selections. (Also fixed a recency bug: `recordRecentPatient` cleared the
  map before reading it, so only one patient was ever retained.)
- Snapshot now also returns `visitAppointmentIds` for today's completed
  appointments (one bounded `visits` query) so Record vs View visit is exact.

## 13.7 — Appointment lifecycle (Calendar details dialog)

- Scheduled: **Start visit** (primary) · View patient · Reschedule/edit ·
  Complete without visit · Mark no-show · Cancel (confirmed).
- Completed: **Record visit** when no linked visit exists, else **View
  visit**; plus Book follow-up. Linkage comes from one bounded range query
  (`loadVisitAppointmentIds`), never N+1.
- Cancelled: **Book again**. No-show: **Reschedule** (opens prefilled booking).
- Invitation states stay truthful (requested/failed/no email/invalid/not
  sent/cancellation) with delivery explicitly unconfirmed; retry unchanged.
- Selecting a palette appointment still lands on its calendar date.

## 13.8 (core) — Consultation workspace

New `ClinicalVisitDialog` (clinical-records feature), hosted identically from
Today, Calendar, and the patient record:

- Patient identity/OP, medical alerts, and active-treatment context
  (record page) stay visible while documenting.
- Fields: chief complaint (prefilled from appointment reason), diagnosis,
  clinical findings, procedures performed, clinical notes, consent, visit
  date/time, finalize toggle.
- **Save visit** and **Save and book follow-up** (host opens the existing
  AppointmentDialog prefilled; booking behaviour stays single-sourced).
- Scheduled appointments complete in the same server transaction via the
  existing `complete_appointment_with_visit` RPC. Walk-ins and
  already-completed appointments use the new **`create_visit` RPC**
  (migration `20261213204730`, applied to the primary project): staff-gated,
  patient/appointment consistency and cancelled-appointment guards raise
  `PT409`; a scheduled appointment passed to it completes atomically;
  finalized clinical records remain server-confirmed and amendable with a
  reason. No duplicate-visit idempotency key was added — the dialog disables
  during save and errors are shown in-dialog without losing entered text.
- Patient record gains Start visit (header), Start/Record/View visit actions
  per appointment row, a Record walk-in visit empty state, and `#visits`
  anchoring. New-patient registration now lands on the record with
  `?startVisit=1`, opening the consultation immediately. The palette's
  current-patient group gains **Start visit** (custom event to the record
  page). Archived patients cannot receive visits (button hidden; RPC also
  rejects).

## Verification

- `npm run typecheck` and `npm run arch:check` pass (213 files, 0 cycles).
  Generated DB types gained the `create_visit` signature to match the
  applied migration.
- Ardia (localhost): Today with needs-attention (completed without
  documentation detected live), consultation dialog with medical alerts
  surfaced from the joined appointment query, Calendar details lifecycle
  actions for a scheduled appointment, patient record Start/View visit
  actions, and Recently accessed populating after in-app navigation.
  Dialogs were opened and cancelled; no clinical rows were created during
  inspection.
- Not deployed in this pass (per directive, deploy requires explicit
  authorization); migration is applied to the primary database.

## Addendum — Today hero redesign (big actions + big search)

Per follow-up direction, Today is now composed around a hero block at the
top: a **big search bar** (live bounded patient search by name/phone/OP with
an inline results dropdown, Enter opens the top match, Escape clears, empty
state offers registration) and two **large action buttons** — **New
Patient** (registration, which lands in the consultation) and **New
Appointment** (opens the existing booking dialog in-page). The small header
quick actions were removed to avoid duplication. Below the hero: conditional
Needs attention, Today's appointments, then **Upcoming Appointments**
(date-grouped) and **Recently Added** (session-accessed patients merged with
most-recent registrations, deduped, cap 5). Verified in Ardia: hero render,
live search results, and in-page booking dialog.

## Remaining / deferred

- 13.9 Clinical Files & Attachments, 13.10 Auth/Team/Profile/Settings,
  13.11 Mobile & PWA, 13.12 integrated pass, 14 predictable UX remain per
  roadmap.
- Consultation treatment-session editing stays in the existing record/form
  flows; the dialog surfaces active-treatment context but does not duplicate
  session editing.
- Drawer swipe / reduced-motion remain unexercised in Ardia (known limit).
