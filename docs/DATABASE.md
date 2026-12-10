# DentalLife Database Schema

## Overview

Single-clinic PostgreSQL database managed via Supabase migrations in `supabase/migrations/`. Types are generated into `src/infrastructure/supabase/database.types.ts` via `npm run db:types` (and verified for drift in CI via `npm run db:types:check` against local Supabase).

## Schemas

- `public` — Exposed API schema for clinical and clinic-directory tables with strict RLS and least-privilege table/column grants.
- `internal` — Non-exposed schema (excluded from PostgREST `db_schemas`) holding RLS predicate helpers (`internal.is_active_clinic_member()`, `internal.is_clinic_admin()`, `internal.is_super_admin()`), `internal.audit_logs`, and Google Calendar integration state (`internal.google_calendar_connections`, `internal.google_calendar_oauth_states`, `internal.google_calendar_sync_jobs`).

## Core Tables (`public`)

1. `patients` — Registration, case-insensitive unique `op_number`, normalized demographics, `date_of_birth` (authoritative when known) + `age_years`/`age_recorded_at` (for historical approximate ages) + `effective_age_years()`, `medical_alerts`, `general_notes`, and `archived_at`/`archived_by`.
2. `appointments` — Clinic calendar bookings (`timestamptz`), `status` (`scheduled`, `completed`, `cancelled`, `no_show`), valid-interval check, `btree_gist` exclusion constraint preventing overlapping `scheduled` ranges, lifecycle transition enforcement, and column-level grants protecting `google_*` sync metadata.
3. `visits` & `visit_revisions` — Clinical consultations (walk-in or linked via `(appointment_id, patient_id)`). Finalized visits (`finalized_at IS NOT NULL`) cannot be edited directly and are amended via `public.amend_visit()`, which writes immutable snapshots to `public.visit_revisions`. `public.complete_appointment_with_visit()` completes an appointment and creates a visit atomically.
4. `treatments` & `treatment_sessions` — Longitudinal treatment plans with `CHECK`-constrained categories and statuses, `completed_at` consistency, optional `visit_id` / `tooth_numbers`, and `treatment_sessions` for multi-visit procedures.
5. `patient_files` — Metadata for private Storage objects (`{patient_id}/{uuid}.{extension}`), `uploaded_by` attribution, `upload_status` (`staged`, `finalized`, `archived`), composite FK `(visit_id, patient_id)`, and controlled RPCs (`finalize_patient_file`, `delete_own_unfinalized_patient_file`, `archive_patient_file`, `delete_patient_file_admin`).
6. `clinics` — Single-clinic metadata (`00000000-0000-0000-0000-000000000001`, `DentalLife Clinic`).
7. `users` — User profile table (`id` -> `auth.users(id)`, `full_name`, `phone`, `designation`, `avatar_url`, `last_login_at`).
8. `clinic_members` — Authoritative clinic membership, `role` (`super_admin`, `admin`, `staff`), and `status` (`active`, `deactivated`), enforcing single-active-`super_admin` and ownership transfer via `public.transfer_super_admin_ownership()`.
9. `access_requests` — Staff onboarding requests (`pending`, `approved`, `rejected`) with lowercase email normalization and unique pending-email constraint.

## Client integration contracts

- **Google Calendar status** uses `public.get_google_calendar_status()` with the authenticated JWT. It resolves the caller from `auth.uid()` and returns five display fields. Encrypted credentials stay in `internal.google_calendar_connections` and the privileged worker RPC.
- **Patient directory** uses `search_active_patients()` for nonempty query terms. The authenticated RPC validates current membership and Auth status, bounds results to at most 100 rows, and exposes the directory and appointment-picker fields. A partial trigram index serves selective substring searches and a partial `updated_at` index supports recent listings and common search terms. [PostgreSQL trigram indexes](https://www.postgresql.org/docs/17/pgtrgm.html)
- **Dashboard** reads one `get_dashboard_snapshot()` response. The security-invoker function uses existing table grants and RLS, computes exact counts, and bounds the display lists before transfer. The caller supplies the clinic's local day and week boundaries.
- **Patient save** is a client composition of three owners: the patient row (`public.patients`), treatment rows (`public.treatments`) and file uploads (`storage` + `public.patient_files`). The database enforces each write independently; there is no cross-domain transaction.
- **File deletion** runs the lifecycle RPC first (`delete_own_unfinalized_patient_file` / `delete_patient_file_admin`), which authorizes, audits and deletes the metadata row and returns the authoritative `storage_path`. Storage cleanup follows. Storage rejects direct SQL deletes, so maintenance must use the Storage API.
- **Visits** are completed and amended only through `public.complete_appointment_with_visit()` and `public.amend_visit()`; direct updates to finalized visits are refused by the trigger. Revision snapshots live in `public.visit_revisions`.
- **Treatments** reference an optional visit through the composite `(visit_id, patient_id)` key, and `treatment_sessions` reference treatment and visit through the same composite keys, so a session can never cross patients.

## Development Seed

`supabase/seed/mock-data.sql` contains synthetic demo records only for local development and automated testing. See [MOCK_DATA.md](MOCK_DATA.md). Never seed real patient records.
