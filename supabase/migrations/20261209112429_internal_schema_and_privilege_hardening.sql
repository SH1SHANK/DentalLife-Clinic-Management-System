-- Phase 1: Create non-exposed `internal` schema, harden default privileges,
-- and enforce least-privilege table grants on `public` tables.

create schema if not exists internal;
revoke all on schema internal from public, anon, authenticated;
-- RLS policies on `public` and `storage.objects` invoke `internal.is_*()` helpers
-- under the caller's role, so `authenticated` needs USAGE on `internal` (not CREATE)
-- while having zero privileges on any `internal` tables or non-granted functions.
grant usage on schema internal to authenticated, service_role;

comment on schema internal is 'Non-exposed internal schema for auth helpers, audit logs, and integration state.';

-- Harden default privileges for postgres-owned objects in `public` and `internal`
alter default privileges for role postgres in schema public
  revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from public, anon, authenticated;

alter default privileges for role postgres in schema internal
  revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema internal
  revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema internal
  revoke all on functions from public, anon, authenticated;

-- Revoke dangerous / unnecessary privileges from PUBLIC, anon, authenticated on all public tables
revoke all on all tables in schema public from public, anon;
revoke truncate, references, trigger, maintain on all tables in schema public from authenticated;
revoke all on all sequences in schema public from public, anon;

-- Explicit least-privilege table grants for `authenticated`
revoke delete on
  public.patients,
  public.appointments,
  public.visits,
  public.treatments,
  public.patient_files,
  public.users,
  public.clinic_members,
  public.clinics,
  public.access_requests
from authenticated;

revoke insert, update on
  public.clinic_members,
  public.clinics,
  public.access_requests,
  public.patient_files
from authenticated;

grant select, insert, update on public.patients to authenticated;
grant select on public.appointments to authenticated;
grant insert (patient_id, start_at, end_at, status, reason, notes) on public.appointments to authenticated;
grant update (patient_id, start_at, end_at, status, reason, notes) on public.appointments to authenticated;
grant select, insert, update on public.visits to authenticated;
grant select, insert, update on public.treatments to authenticated;
grant select on public.patient_files to authenticated;
grant insert (patient_id, visit_id, category, original_file_name, storage_path, mime_type, file_size, description) on public.patient_files to authenticated;
grant select on public.clinics, public.clinic_members, public.access_requests to authenticated;
grant select on public.users to authenticated;
grant update (full_name, phone, designation, avatar_url) on public.users to authenticated;

-- Explicit least-privilege table grants for `service_role` (derived from Edge Function dependencies)
revoke all on
  public.patients,
  public.appointments,
  public.visits,
  public.treatments,
  public.patient_files
from service_role;

grant select on public.patients to service_role;
grant select on public.appointments to service_role;
grant update (google_event_id, google_calendar_id, google_sync_status, google_synced_at, google_sync_error, google_sync_revision) on public.appointments to service_role;
grant select, insert, update, delete on public.users, public.clinic_members to service_role;
grant select, insert, update on public.access_requests to service_role;
grant select on public.clinics to service_role;
