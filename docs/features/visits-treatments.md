# Visits & treatments

## Purpose

The clinical encounter record: what the patient presented with, what was
found and done, and how the ongoing treatment plan is progressing — kept
as one connected history per patient.

## User workflow

- **Record a visit** from Today ("New visit"), the calendar, or the
  patient record. Walk-ins need no appointment; linked visits complete
  their appointment atomically.
- **Complete/start visits** from Next Up or the calendar; the visit
  dialog captures chief complaint, findings, diagnosis, procedures,
  consent, and notes, with treatment sessions linked to plan items.
- **Amend** a finalized visit by creating an amendment: the original
  content, actor, time, and reason are preserved in `internal.audit_logs`
  and surfaced read-only through `visit_amendments`.
- **Treatments** are planned on the patient form (inside `save_patient_tx`)
  and tracked to completion from the record's treatment section.
- **Visit attachments**: the New Visit dialog stages clinical files
  (same three sources and local processing as patient files — see
  [clinical files](clinical-files.md)) and attaches them to the visit
  once it exists; if an upload partially fails, the visit stays saved,
  the dialog stays open, and the remaining files can be retried there
  without duplicating the visit.

## System behaviour

```mermaid
flowchart LR
  Appt["Appointment<br/>(scheduled)"] -->|complete with visit| Visit["Visit<br/>(finalized)"]
  WalkIn["Walk-in"] --> Visit
  Visit --> Sessions["Treatment sessions"]
  Visit --> Amend["Amendment<br/>(append-only audit)"]
  Plan["Treatment plan"] --> Sessions
```

One visit per appointment is enforced by a unique constraint; composite
foreign keys `(appointment_id, patient_id)` make cross-patient linkage
unrepresentable. Completion + finalization happen inside one transaction
(`complete_appointment_with_visit`, `create_visit`) — a visit cannot exist
half-linked.

## Permissions

Active staff create/complete visits; amendments append-only for anyone
with record access, always attributed. The `visit_amendments` view is the
only staff-facing window into `internal.audit_logs`.

## Validation and failure handling

Duplicate completion loses at the unique constraint (surfaced as a calm
conflict, §10 error family). Amending requires a reason. Known permissive
edges (accepted, recorded in [DATABASE.md](../DATABASE.md)): `create_visit`
does not reject linking to a `no_show` appointment (uniqueness still
guarantees one visit), and status-only completion without a visit exists
alongside the documented complete-with-visit flow.

## Implementation references

- UI: `src/features/clinical-records/` (visit dialogs), record sections in
  `src/features/patients/pages/PatientRecordPage.tsx`
- API: `src/features/clinical-records/api/visits.ts`,
  `src/features/treatments/api/treatments.ts`
- RPCs: `create_visit`, `complete_appointment_with_visit`, `amend_visit`
