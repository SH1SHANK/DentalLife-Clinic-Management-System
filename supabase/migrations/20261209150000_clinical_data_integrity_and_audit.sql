-- Phase 3: Clinical data integrity, dynamic age, OP normalization,
-- appointment lifecycle, visit revisions, treatment-visit linkage, and audit triggers.

-- 1) Patients: DOB-authoritative age, uncertainty preservation, OP uniqueness, archival attribution
alter table public.patients
  add column if not exists age_recorded_at date,
  add column if not exists archived_by uuid references auth.users(id) on delete set null;

update public.patients
set age_recorded_at = created_at::date
where age_years is not null
  and date_of_birth is null
  and age_recorded_at is null;

alter table public.patients
  drop constraint if exists patients_dob_reasonable,
  add constraint patients_dob_reasonable
    check (date_of_birth is null or (date_of_birth >= '1900-01-01'::date and date_of_birth <= current_date)),
  drop constraint if exists patients_blood_group_valid,
  add constraint patients_blood_group_valid
    check (blood_group is null or blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown')),
  drop constraint if exists patients_sex_valid,
  add constraint patients_sex_valid
    check (sex is null or sex in ('Male', 'Female', 'Other')),
  drop constraint if exists patients_email_valid,
  add constraint patients_email_valid
    check (email is null or (char_length(email) between 5 and 254 and email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$')),
  drop constraint if exists patients_full_name_length,
  add constraint patients_full_name_length
    check (char_length(btrim(full_name)) between 1 and 120),
  drop constraint if exists patients_op_number_length,
  add constraint patients_op_number_length
    check (char_length(btrim(op_number)) between 1 and 40);

create unique index if not exists patients_lower_op_number_idx
  on public.patients (lower(btrim(op_number)));

create or replace function internal.effective_patient_age(
  p_dob date,
  p_approx_age smallint,
  p_recorded_at date default null
)
returns smallint
language sql
stable
set search_path = ''
as $$
  select case
    when p_dob is not null then
      greatest(0, extract(year from age(current_date, p_dob))::int)::smallint
    when p_approx_age is not null and p_recorded_at is not null then
      least(125, greatest(0, p_approx_age + extract(year from age(current_date, p_recorded_at))::int))::smallint
    else p_approx_age
  end;
$$;

create or replace function public.effective_age_years(p public.patients)
returns smallint
language sql
stable
set search_path = ''
as $$
  select internal.effective_patient_age(p.date_of_birth, p.age_years, p.age_recorded_at);
$$;

revoke execute on function internal.effective_patient_age(date, smallint, date) from public, anon;
grant execute on function internal.effective_patient_age(date, smallint, date) to authenticated, service_role;
revoke execute on function public.effective_age_years(public.patients) from public, anon;
grant execute on function public.effective_age_years(public.patients) to authenticated, service_role;

create or replace function internal.normalize_and_audit_patient()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  new.op_number := btrim(new.op_number);
  new.full_name := btrim(new.full_name);
  new.email := lower(nullif(btrim(new.email), ''));
  new.phone := nullif(btrim(new.phone), '');
  new.phone_secondary := nullif(btrim(new.phone_secondary), '');
  new.address := nullif(btrim(new.address), '');
  new.medical_alerts := nullif(btrim(new.medical_alerts), '');
  new.general_notes := nullif(btrim(new.general_notes), '');

  if new.date_of_birth is not null then
    -- Authoritative DOB supersedes approximate age
    new.age_years := null;
    new.age_recorded_at := null;
  elsif new.age_years is not null and new.age_recorded_at is null then
    new.age_recorded_at := current_date;
  elsif new.age_years is null then
    new.age_recorded_at := null;
  end if;

  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;

    if new.op_number is distinct from old.op_number and not internal.is_clinic_admin() then
      raise insufficient_privilege using message = 'Only administrators can change a patient OP number';
    end if;

    if new.archived_at is not null and old.archived_at is null then
      new.archived_by := coalesce(new.archived_by, v_uid);
      perform internal.log_audit_event(
        v_uid,
        case when internal.is_super_admin() then 'super_admin' when internal.is_clinic_admin() then 'admin' else 'staff' end,
        'patient_archived',
        'patients',
        new.id::text,
        jsonb_build_object('op_number', new.op_number)
      );
    elsif new.archived_at is null and old.archived_at is not null then
      new.archived_by := null;
      perform internal.log_audit_event(
        v_uid,
        case when internal.is_super_admin() then 'super_admin' when internal.is_clinic_admin() then 'admin' else 'staff' end,
        'patient_restored',
        'patients',
        new.id::text,
        jsonb_build_object('op_number', new.op_number)
      );
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function internal.normalize_and_audit_patient() from public, anon, authenticated;

drop trigger if exists patients_normalize_and_audit on public.patients;
create trigger patients_normalize_and_audit
  before insert or update on public.patients
  for each row execute function internal.normalize_and_audit_patient();

-- 2) Appointments: lifecycle validation, archived-patient block, visit-linkage lock
create or replace function internal.enforce_appointment_invariants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.patients p where p.id = new.patient_id and p.archived_at is not null) then
      raise exception 'Cannot schedule an appointment for an archived patient';
    end if;
    return new;
  end if;

  new.created_at := old.created_at;

  if new.patient_id is distinct from old.patient_id then
    if exists (select 1 from public.visits v where v.appointment_id = old.id) then
      raise exception 'Cannot reassign patient on an appointment that already has a clinical visit';
    end if;
    if exists (select 1 from public.patients p where p.id = new.patient_id and p.archived_at is not null) then
      raise exception 'Cannot assign an appointment to an archived patient';
    end if;
  end if;

  if new.status is distinct from old.status then
    if old.status = 'completed' then
      raise exception 'Completed appointments cannot transition to %', new.status;
    elsif old.status = 'cancelled' and new.status not in ('scheduled') then
      raise exception 'Cancelled appointments can only be reinstated to scheduled';
    elsif old.status = 'no_show' and new.status not in ('scheduled') then
      raise exception 'No-show appointments can only be reinstated to scheduled';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function internal.enforce_appointment_invariants() from public, anon, authenticated;

drop trigger if exists appointments_enforce_invariants on public.appointments;
create trigger appointments_enforce_invariants
  before insert or update on public.appointments
  for each row execute function internal.enforce_appointment_invariants();

-- 3) Visits & dedicated append-only visit_revisions
alter table public.visits
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists finalized_at timestamptz,
  add column if not exists amended_at timestamptz,
  add column if not exists amended_by uuid references auth.users(id) on delete set null,
  add column if not exists amendment_reason text;

create table if not exists public.visit_revisions (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits(id) on delete restrict,
  patient_id uuid not null references public.patients(id) on delete restrict,
  revision_number integer not null check (revision_number > 0),
  previous_data jsonb not null,
  amendment_reason text not null check (char_length(btrim(amendment_reason)) between 3 and 500),
  amended_by uuid references auth.users(id) on delete set null,
  amended_at timestamptz not null default now(),
  unique (visit_id, revision_number)
);

alter table public.visit_revisions enable row level security;
revoke all on public.visit_revisions from public, anon, authenticated, service_role;
grant select on public.visit_revisions to authenticated;

create policy "Clinic members read visit_revisions"
  on public.visit_revisions for select to authenticated
  using ((select internal.is_active_clinic_member()));

create or replace function internal.enforce_visit_invariants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_allow_amend boolean := current_setting('dentallife.allow_visit_amendment', true) = 'on';
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.patients p where p.id = new.patient_id and p.archived_at is not null) then
      raise exception 'Cannot record a clinical visit for an archived patient';
    end if;
    new.created_by := coalesce(new.created_by, v_uid);
    return new;
  end if;

  new.created_at := old.created_at;
  new.created_by := old.created_by;

  if new.patient_id is distinct from old.patient_id then
    raise exception 'Visit patient_id is immutable';
  end if;
  if new.appointment_id is distinct from old.appointment_id then
    raise exception 'Visit appointment_id is immutable';
  end if;

  if old.finalized_at is not null and not v_allow_amend then
    raise insufficient_privilege using message = 'Finalized clinical visits cannot be edited directly; use amend_visit()';
  end if;

  return new;
end;
$$;

revoke execute on function internal.enforce_visit_invariants() from public, anon, authenticated;

drop trigger if exists visits_enforce_invariants on public.visits;
create trigger visits_enforce_invariants
  before insert or update on public.visits
  for each row execute function internal.enforce_visit_invariants();

create or replace function public.amend_visit(
  p_visit_id uuid,
  p_chief_complaint text default null,
  p_clinical_findings text default null,
  p_diagnosis text default null,
  p_clinical_notes text default null,
  p_procedures_performed text default null,
  p_consent_details text default null,
  p_reason text default null
)
returns public.visits
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_visit public.visits%rowtype;
  v_next_rev integer;
  v_updated public.visits%rowtype;
begin
  if not internal.is_active_clinic_member() then
    raise insufficient_privilege using message = 'Active clinic membership required';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'An amendment reason (at least 3 characters) is required';
  end if;

  select * into v_visit
  from public.visits
  where id = p_visit_id
  for update;

  if not found then
    raise exception 'Visit not found';
  end if;

  select coalesce(max(vr.revision_number), 0) + 1
  into v_next_rev
  from public.visit_revisions vr
  where vr.visit_id = p_visit_id;

  insert into public.visit_revisions (
    visit_id,
    patient_id,
    revision_number,
    previous_data,
    amendment_reason,
    amended_by
  )
  values (
    v_visit.id,
    v_visit.patient_id,
    v_next_rev,
    jsonb_build_object(
      'chief_complaint', v_visit.chief_complaint,
      'clinical_findings', v_visit.clinical_findings,
      'diagnosis', v_visit.diagnosis,
      'clinical_notes', v_visit.clinical_notes,
      'procedures_performed', v_visit.procedures_performed,
      'consent_details', v_visit.consent_details
    ),
    btrim(p_reason),
    v_uid
  );

  perform set_config('dentallife.allow_visit_amendment', 'on', true);

  update public.visits
  set chief_complaint = coalesce(p_chief_complaint, chief_complaint),
      clinical_findings = coalesce(p_clinical_findings, clinical_findings),
      diagnosis = coalesce(p_diagnosis, diagnosis),
      clinical_notes = coalesce(p_clinical_notes, clinical_notes),
      procedures_performed = coalesce(p_procedures_performed, procedures_performed),
      consent_details = coalesce(p_consent_details, consent_details),
      finalized_at = coalesce(finalized_at, now()),
      amended_at = now(),
      amended_by = v_uid,
      amendment_reason = btrim(p_reason)
  where id = p_visit_id
  returning * into v_updated;

  perform internal.log_audit_event(
    v_uid,
    case when internal.is_super_admin() then 'super_admin' when internal.is_clinic_admin() then 'admin' else 'staff' end,
    'visit_amended',
    'visits',
    p_visit_id::text,
    jsonb_build_object('revision_number', v_next_rev)
  );

  return v_updated;
end;
$$;

revoke execute on function public.amend_visit(uuid, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.amend_visit(uuid, text, text, text, text, text, text, text) to authenticated;

create or replace function public.complete_appointment_with_visit(
  p_appointment_id uuid,
  p_visited_at timestamptz default now(),
  p_chief_complaint text default null,
  p_clinical_findings text default null,
  p_diagnosis text default null,
  p_clinical_notes text default null,
  p_procedures_performed text default null,
  p_consent_details text default null,
  p_finalize boolean default true
)
returns public.visits
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_appt public.appointments%rowtype;
  v_visit public.visits%rowtype;
begin
  if not internal.is_active_clinic_member() then
    raise insufficient_privilege using message = 'Active clinic membership required';
  end if;

  select * into v_appt
  from public.appointments
  where id = p_appointment_id
  for update;

  if not found then
    raise exception 'Appointment not found';
  end if;
  if v_appt.status <> 'scheduled' then
    raise exception 'Only scheduled appointments can be completed with a visit';
  end if;

  update public.appointments
  set status = 'completed'
  where id = p_appointment_id;

  insert into public.visits (
    patient_id,
    appointment_id,
    visited_at,
    chief_complaint,
    clinical_findings,
    diagnosis,
    clinical_notes,
    procedures_performed,
    consent_details,
    created_by,
    finalized_at
  )
  values (
    v_appt.patient_id,
    v_appt.id,
    coalesce(p_visited_at, now()),
    p_chief_complaint,
    p_clinical_findings,
    p_diagnosis,
    p_clinical_notes,
    p_procedures_performed,
    p_consent_details,
    v_uid,
    case when p_finalize then now() else null end
  )
  returning * into v_visit;

  return v_visit;
end;
$$;

revoke execute on function public.complete_appointment_with_visit(uuid, timestamptz, text, text, text, text, text, text, boolean) from public, anon;
grant execute on function public.complete_appointment_with_visit(uuid, timestamptz, text, text, text, text, text, text, boolean) to authenticated;

-- 4) Treatments: optional visit linkage (same patient), tooth notation, status/date consistency
alter table public.treatments
  add column if not exists visit_id uuid,
  add column if not exists tooth_numbers text[];

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'treatments_visit_patient_fk'
  ) then
    alter table public.treatments
      add constraint treatments_visit_patient_fk
      foreign key (visit_id, patient_id)
      references public.visits(id, patient_id)
      on delete restrict;
  end if;
end;
$$;

-- Normalize any existing completed treatments missing completed_at
update public.treatments
set completed_at = coalesce(updated_at, created_at, now())
where status = 'completed' and completed_at is null;

update public.treatments
set completed_at = null
where status <> 'completed' and completed_at is not null;

alter table public.treatments
  drop constraint if exists treatments_completed_at_consistency,
  add constraint treatments_completed_at_consistency
    check ((status = 'completed' and completed_at is not null) or (status <> 'completed' and completed_at is null));

create or replace function internal.enforce_treatment_invariants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.patients p where p.id = new.patient_id and p.archived_at is not null) then
      raise exception 'Cannot record treatments for an archived patient';
    end if;
  else
    new.created_at := old.created_at;
    if new.patient_id is distinct from old.patient_id then
      raise exception 'Treatment patient_id is immutable';
    end if;
    if old.status = 'completed' and new.status in ('planned', 'in_progress') then
      raise exception 'Completed treatments cannot revert to %', new.status;
    end if;
  end if;

  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    perform internal.log_audit_event(
      v_uid,
      case when internal.is_super_admin() then 'super_admin' when internal.is_clinic_admin() then 'admin' else 'staff' end,
      'treatment_status_changed',
      'treatments',
      new.id::text,
      jsonb_build_object('from', old.status, 'to', new.status)
    );
  end if;

  return new;
end;
$$;

revoke execute on function internal.enforce_treatment_invariants() from public, anon, authenticated;

drop trigger if exists treatments_enforce_invariants on public.treatments;
create trigger treatments_enforce_invariants
  before insert or update on public.treatments
  for each row execute function internal.enforce_treatment_invariants();

-- 5) Admin-only audit log reader RPC (redacted / non-PII operational metadata)
create or replace function public.get_audit_logs(p_limit integer default 100)
returns table (
  id uuid,
  occurred_at timestamptz,
  actor_id uuid,
  actor_role text,
  action text,
  entity_type text,
  entity_id text,
  metadata jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not internal.is_clinic_admin() then
    raise insufficient_privilege using message = 'Administrator access required';
  end if;

  return query
  select
    al.id,
    al.occurred_at,
    al.actor_id,
    al.actor_role,
    al.action,
    al.entity_type,
    al.entity_id,
    al.metadata
  from internal.audit_logs al
  order by al.occurred_at desc
  limit greatest(1, least(coalesce(p_limit, 100), 500));
end;
$$;

revoke execute on function public.get_audit_logs(integer) from public, anon;
grant execute on function public.get_audit_logs(integer) to authenticated;
