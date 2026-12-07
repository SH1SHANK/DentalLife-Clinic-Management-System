-- DentalLife Clinic Management System: Initial Schema
-- Single-clinic, single-dentist PostgreSQL schema.

create extension if not exists btree_gist;

-- Shared updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Patients
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  op_number text not null unique,
  full_name text not null,
  age_years smallint,
  date_of_birth date,
  sex text,
  phone text,
  email text,
  address text,
  blood_group text,
  medical_alerts text,
  general_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint patients_op_number_not_blank check (btrim(op_number) <> ''),
  constraint patients_full_name_not_blank check (btrim(full_name) <> ''),
  constraint patients_age_reasonable check (age_years is null or age_years between 0 and 125)
);

-- 2. Appointments
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'scheduled',
  reason text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointments_valid_interval check (end_at > start_at),
  constraint appointments_id_patient_unique unique (id, patient_id),
  constraint appointments_valid_status check (
    status in ('scheduled', 'completed', 'cancelled', 'no_show')
  ),
  constraint appointments_no_scheduled_overlap
    exclude using gist (
      tstzrange(start_at, end_at, '[)') with &&
    )
    where (status = 'scheduled')
);

-- 3. Visits
create table public.visits (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  appointment_id uuid unique,
  visited_at timestamptz not null default now(),
  chief_complaint text,
  clinical_findings text,
  diagnosis text,
  clinical_notes text,
  procedures_performed text,
  consent_details text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint visits_id_patient_unique unique (id, patient_id),
  constraint visits_appointment_patient_fk
    foreign key (appointment_id, patient_id)
    references public.appointments(id, patient_id)
    on delete restrict
);

-- 4. Treatments
create table public.treatments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  treatment_type text not null,
  description text,
  status text not null default 'planned',
  treatment_date date,
  estimated_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint treatments_valid_type check (
    treatment_type in (
      'RCT', 'Crown', 'Implants', 'Fillings', 'Scaling',
      'Extraction', 'RPD', 'FPD', 'Braces / Aligners', 'Other'
    )
  ),
  constraint treatments_valid_status check (
    status in ('planned', 'in_progress', 'completed', 'on_hold', 'cancelled')
  )
);

-- 5. Patient Files (metadata only; binaries live in private Storage)
create table public.patient_files (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  visit_id uuid,
  category text not null,
  original_file_name text not null,
  storage_path text not null unique,
  mime_type text not null,
  file_size bigint not null,
  description text,
  created_at timestamptz not null default now(),
  constraint patient_files_visit_patient_fk
    foreign key (visit_id, patient_id)
    references public.visits(id, patient_id)
    on delete restrict,
  constraint patient_files_valid_category check (
    category in ('profile_photo', 'clinical_photo', 'xray', 'document', 'other')
  ),
  constraint patient_files_positive_size check (file_size > 0)
);

-- Purposeful indexes
create index patients_active_name_idx
  on public.patients (full_name)
  where archived_at is null;

create index patients_phone_idx
  on public.patients (phone)
  where phone is not null;

create index appointments_patient_start_idx
  on public.appointments (patient_id, start_at desc);

create index appointments_start_idx
  on public.appointments (start_at)
  where status = 'scheduled';

create index visits_patient_date_idx
  on public.visits (patient_id, visited_at desc);

create index treatments_patient_status_idx
  on public.treatments (patient_id, status);

create index treatments_worklist_idx
  on public.treatments (estimated_date)
  where status in ('planned', 'in_progress');

create index patient_files_patient_created_idx
  on public.patient_files (patient_id, created_at desc);

create index patient_files_visit_idx
  on public.patient_files (visit_id)
  where visit_id is not null;

-- Shared updated_at triggers
create trigger set_patients_updated_at
  before update on public.patients
  for each row execute function public.set_updated_at();

create trigger set_appointments_updated_at
  before update on public.appointments
  for each row execute function public.set_updated_at();

create trigger set_visits_updated_at
  before update on public.visits
  for each row execute function public.set_updated_at();

create trigger set_treatments_updated_at
  before update on public.treatments
  for each row execute function public.set_updated_at();
