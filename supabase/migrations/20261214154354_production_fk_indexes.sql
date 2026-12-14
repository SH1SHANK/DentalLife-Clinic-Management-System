-- Production readiness PR-13: covering indexes for foreign keys flagged
-- by the Supabase performance advisor (unindexed_foreign_keys). Additive
-- only; no data or constraint changes.
create index if not exists audit_logs_actor_id_idx on internal.audit_logs (actor_id);
create index if not exists access_requests_approved_user_id_idx on public.access_requests (approved_user_id);
create index if not exists clinic_settings_updated_by_idx on public.clinic_settings (updated_by);
create index if not exists patient_files_archived_by_idx on public.patient_files (archived_by);
create index if not exists patients_archived_by_idx on public.patients (archived_by);
create index if not exists staff_deactivated_by_idx on public.staff (deactivated_by);
create index if not exists treatment_sessions_created_by_idx on public.treatment_sessions (created_by);
create index if not exists treatment_sessions_treatment_patient_idx on public.treatment_sessions (treatment_id, patient_id);
create index if not exists treatments_visit_patient_idx on public.treatments (visit_id, patient_id);
create index if not exists visits_amended_by_idx on public.visits (amended_by);
create index if not exists visits_appointment_patient_idx on public.visits (appointment_id, patient_id);
create index if not exists visits_created_by_idx on public.visits (created_by);
