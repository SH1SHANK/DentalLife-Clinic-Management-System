-- DentalLife Phase 1.1: Security & Integrity Hardening
-- 1. Restrict RLS policies to admin-controlled app_metadata.role = 'dentist'
-- 2. Enforce least-privilege table grants (no DELETE on clinical records)
-- 3. Enforce Storage object path convention {patient_id}/{uuid}.{ext}

-- Revoke overly broad DELETE grants on clinical tables
revoke delete on public.patients from authenticated;
revoke delete on public.appointments from authenticated;
revoke delete on public.visits from authenticated;
revoke delete on public.treatments from authenticated;
revoke update on public.patient_files from authenticated;

-- Replace permissive auth.uid() IS NOT NULL policies with dentist app_metadata check
drop policy if exists "Authenticated dentist full access on patients" on public.patients;
create policy "Dentist access on patients"
  on public.patients
  for all
  to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist');

drop policy if exists "Authenticated dentist full access on appointments" on public.appointments;
create policy "Dentist access on appointments"
  on public.appointments
  for all
  to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist');

drop policy if exists "Authenticated dentist full access on visits" on public.visits;
create policy "Dentist access on visits"
  on public.visits
  for all
  to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist');

drop policy if exists "Authenticated dentist full access on treatments" on public.treatments;
create policy "Dentist access on treatments"
  on public.treatments
  for all
  to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist');

drop policy if exists "Authenticated dentist full access on patient_files" on public.patient_files;
create policy "Dentist access on patient_files"
  on public.patient_files
  for all
  to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist');

-- Harden Storage policies on storage.objects for patient-files
drop policy if exists "Authenticated dentist can read patient files" on storage.objects;
create policy "Dentist can read patient files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'patient-files'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist'
  );

drop policy if exists "Authenticated dentist can upload patient files" on storage.objects;
create policy "Dentist can upload patient files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'patient-files'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist'
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$'
  );

drop policy if exists "Authenticated dentist can update patient files" on storage.objects;
create policy "Dentist can update patient files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'patient-files'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist'
  )
  with check (
    bucket_id = 'patient-files'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist'
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$'
  );

drop policy if exists "Authenticated dentist can delete patient files" on storage.objects;
create policy "Dentist can delete patient files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'patient-files'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist'
  );
