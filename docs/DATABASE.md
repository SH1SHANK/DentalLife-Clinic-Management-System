# DentalLife Database Schema

## Overview

Single-clinic PostgreSQL database managed via Supabase migrations in `supabase/migrations/`.

## Core Tables

1. `patients` — Registration, unique `op_number` (preserving prefixes/leading zeros), demographics, `medical_alerts`, `general_notes`, and `archived_at`.
2. `appointments` — Clinic calendar bookings (`timestamptz`), `status` (`scheduled`, `completed`, `cancelled`, `no_show`), interval check (`end_at > start_at`), and `btree_gist` exclusion constraint preventing overlapping `scheduled` `[start_at, end_at)` ranges.
3. `visits` — Clinical consultations, walk-in or linked to an appointment via composite FK `(appointment_id, patient_id) -> appointments(id, patient_id)`.
4. `treatments` — Past, planned, and ongoing treatments with `CHECK`-constrained categories (`RCT`, `Crown`, `Implants`, `Fillings`, `Scaling`, `Extraction`, `RPD`, `FPD`, `Braces / Aligners`, `Other`) and statuses (`planned`, `in_progress`, `completed`, `on_hold`, `cancelled`).
5. `patient_files` — Metadata for private Storage objects (`{patient_id}/{uuid}.{extension}`), with composite FK `(visit_id, patient_id) -> visits(id, patient_id)`.

6. `clinics` — Single-clinic metadata (`DentalLife Clinic`).
7. `users` — Authoritative user profiles (`id` -> `auth.users(id)`), `role` (`super_admin`, `admin`, `staff`), `status` (`active`, `deactivated`), `phone`, `designation`, `avatar_url`, and `last_login_at`, with `users_single_super_admin_idx` and triggers protecting `super_admin` and blocking self-role/status changes.
8. `clinic_members` — Clinic membership table synchronized with `public.users`.
9. `access_requests` — Staff onboarding requests (`pending`, `approved`, `rejected`) with lowercase email normalization and unique pending-email constraint.

## Migrations

- `20261206231500_initial_schema.sql`: `btree_gist` extension, shared `set_updated_at()` trigger function, 5 core tables, constraints, and indexes.
- `20261206231600_rls_and_storage.sql`: Initial RLS policies and private `patient-files` Storage bucket.
- `20261206232000_harden_rls_grants_and_storage.sql`: Hardens RLS, revokes `DELETE` on clinical tables, and enforces `{patient_id}/{uuid}.{ext}` Storage object paths.
- `20261207101856_add_phone_secondary_and_delete_grants.sql`: Secondary phone support and delete grants alignment.
- `20261207180000_google_calendar_sync.sql`: Adds encrypted Google connection/state storage, private sync outbox, appointment sync metadata, transactional enqueue triggers, worker claim/retry functions, and a one-minute Cron schedule.
- `20261207210000_auth_rbac_and_access_requests.sql`: Adds `clinics`, `clinic_members`, `access_requests`, and updates clinical/storage RLS policies.
- `20261207220000_users_profiles_and_super_admin.sql`: Adds `public.users`, 3-role hierarchy (`super_admin`, `admin`, `staff`), `is_super_admin()`, `user-avatars` private storage bucket, and safe migration of existing accounts.

Google credentials and OAuth state are held in RLS-enabled tables with no `anon` or `authenticated` grants or policies. Only Edge Functions using the service role can access them. Appointment and patient-email changes create versioned outbox jobs in the same transaction as the source record update.

## Development Seed

`supabase/seed.sql` contains synthetic demo records only for local development and automated testing. Never seed real patient records.
