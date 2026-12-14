# DentalLife database

The Data API exposes `public`, never `internal`. Supabase Auth owns credentials. The linked migration history goes from `20261210180000` to `20261214154354` (see `supabase/migrations/`; latest: production FK indexes); do not replay the separate Phase 10 branch over either schema. See [cutover requirements](archive/PHASE_12_REPORT.md).

- `staff` joins Auth by primary key. RLS checks active staff and limits directory reads and access-request resolutions to administrators. Ordinary self-service edits cannot set a role or status.
- `patients` has unique OP numbers, contact and medical information, date of birth and a revision. Keep legacy age-only observations without inventing dates of birth. `save_patient_tx` commits patient and treatment edits together. Retry the identical operation ID and input after an uncertain response; resolve stale revisions against the current record before submitting a new edit.
- `appointments` owns start/end instants, status and invitation state. The exclusion constraint serializes overlapping scheduled bookings. A Google failure cannot roll back a booking.
- `visits` records encounters. Completion and finalization are transactional. Amendments retain the previous content, actor, time and reason in `internal.audit_logs`; staff read clinical history through `visit_amendments`.
- `treatments` stores plans. `treatment_sessions` preserves the many-to-many relationship between treatments and visits, including session observations. Patient-aware foreign keys prevent cross-patient associations.
- `patient_files` stores metadata and lifecycle state, never file contents or public URLs. R2 operations use server-only credentials.
- `access_requests` stores applications and decisions. The anonymous submission function enforces a quota and avoids disclosing staff status.
- The clinic Google credential is fixed backend configuration (`GOOGLE_REFRESH_TOKEN` Edge secret for `GOOGLE_CALENDAR_ACCOUNT_EMAIL`) — there is no connection table. See [Google configuration](GOOGLE_CALENDAR.md).

Use `SUPABASE_STACK=<development-stack> npm run db:types` after applying forward migrations locally. Do not reset a shared database or seed a clinical environment.
