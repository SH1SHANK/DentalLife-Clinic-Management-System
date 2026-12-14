# Patients

## Purpose

One longitudinal record per person: identity and contact details, medical
alerts, and everything clinical that accumulates around them — visits,
treatments, appointments, and files — reachable in one place.

## User workflow

- **Directory** (`/patients`): search (token-AND across name/OP/phone, see
  [search](search.md)), quick filters (all, new this month, upcoming,
  active treatments), sortable columns, OP-number copy, inline booking.
- **Register** (`/patients/new`): demographics, contacts, medical alerts,
  blood group, and initial treatments in one transactional save.
- **Record** (`/patients/:id`): overview with appointments, visits,
  treatments, documents, and patient information sections; every section
  has a purpose-built empty state with its next action.
- **Edit** (`/patients/:id/edit`): same form with staged file uploads;
  saves through the same RPC as registration.

## System behaviour

All writes go through `save_patient_tx` (revision-checked, operation-id
idempotent) or `set_patient_archived_tx`. OP numbers are unique
case-insensitively; duplicates are rejected before insert. Archiving is
soft (`archived_at`) — records are never hard-deleted, preserving audit
history. Archived patients cannot be booked or visited (RPC + trigger
checks) and surface demoted, badged, in search rather than hidden.

## Data model

`patients` (id, OP number unique, demographics incl. legacy age-only
observations preserved without invented birth dates, contacts, medical
alerts, blood group, revision) 1—n `appointments`, `visits`, `treatments`,
`patient_files`. Directory enrichment (last visit, next appointment,
past-due counts, active treatment) is computed set-wise in
`loadPatientDirectoryExtras` — never per-row requests.

## Permissions

Active staff read; `patients.manage` creates/edits/archives. OP-number
changes additionally need `patients.change_op_number`. Search hits follow
the same RLS as the directory.

## Validation and rules

Phone validated with libphonenumber-js (IN default); OP uniqueness and
revision conflicts return typed conflicts (PT409) with the current record
for three-way comparison. Retrying the identical operation ID after an
uncertain response is safe (idempotent replay).

## Failure handling

Directory load failures render an inline error with retry (never a fake
empty list). Stale-revision saves surface a conflict dialog prompting
reload-and-compare rather than overwriting.

## Implementation references

- UI: `src/features/patients/pages/`, `components/PatientCommandPalette.tsx`
- API: `src/features/patients/api/{patients,patient-search}.ts`
- Engine: `src/features/patients/api/patient-search-engine.ts`
- RPCs: `save_patient_tx`, `set_patient_archived_tx`, `search_clinical_text`

## Extension guide

New patient fields belong in the form model (`model/patient-form.ts`), the
`save_patient_tx` payload, and the migration — in that order, with the RPC
staying the only write path. Directory columns read from
`loadPatientDirectoryExtras`, not per-row fetches.
