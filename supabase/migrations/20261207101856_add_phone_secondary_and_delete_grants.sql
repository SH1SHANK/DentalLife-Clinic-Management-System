-- Additive migration:
-- 1. Add nullable phone_secondary column to public.patients
-- 2. Re-grant DELETE on public.treatments and public.patient_files to authenticated (gated by existing dentist RLS)

alter table public.patients
  add column if not exists phone_secondary text;

grant delete on public.treatments to authenticated;
grant delete on public.patient_files to authenticated;
