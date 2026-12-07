-- DentalLife Clinic Management System: RLS & Private Storage Policies
-- Single-dentist MVP: public sign-up must remain disabled in Supabase Auth.

-- Enable RLS on all five core tables
alter table public.patients enable row level security;
alter table public.appointments enable row level security;
alter table public.visits enable row level security;
alter table public.treatments enable row level security;
alter table public.patient_files enable row level security;

-- Restrict table privileges to authenticated role only
revoke all on public.patients from anon, public;
revoke all on public.appointments from anon, public;
revoke all on public.visits from anon, public;
revoke all on public.treatments from anon, public;
revoke all on public.patient_files from anon, public;

grant select, insert, update, delete on public.patients to authenticated;
grant select, insert, update, delete on public.appointments to authenticated;
grant select, insert, update, delete on public.visits to authenticated;
grant select, insert, update, delete on public.treatments to authenticated;
grant select, insert, update, delete on public.patient_files to authenticated;

-- Table RLS policies (authenticated dentist only)
create policy "Authenticated dentist full access on patients"
  on public.patients
  for all
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

create policy "Authenticated dentist full access on appointments"
  on public.appointments
  for all
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

create policy "Authenticated dentist full access on visits"
  on public.visits
  for all
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

create policy "Authenticated dentist full access on treatments"
  on public.treatments
  for all
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

create policy "Authenticated dentist full access on patient_files"
  on public.patient_files
  for all
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

-- Private Storage bucket: patient-files
insert into storage.buckets (id, name, public)
values ('patient-files', 'patient-files', false)
on conflict (id) do update set public = false;

-- Storage RLS policies for patient-files
create policy "Authenticated dentist can read patient files"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'patient-files' and (select auth.uid()) is not null);

create policy "Authenticated dentist can upload patient files"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'patient-files' and (select auth.uid()) is not null);

create policy "Authenticated dentist can update patient files"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'patient-files' and (select auth.uid()) is not null)
  with check (bucket_id = 'patient-files' and (select auth.uid()) is not null);

create policy "Authenticated dentist can delete patient files"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'patient-files' and (select auth.uid()) is not null);
