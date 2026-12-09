-- Phase 7: Force archived_by attribution to auth.uid() and add
-- treatment_sessions for multi-visit longitudinal treatments.

-- 1) Prevent forged archived_by attribution on patients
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
    new.age_years := null;
    new.age_recorded_at := null;
  elsif new.age_years is not null and new.age_recorded_at is null then
    new.age_recorded_at := current_date;
  elsif new.age_years is null then
    new.age_recorded_at := null;
  end if;

  if tg_op = 'INSERT' then
    if new.archived_at is not null then
      new.archived_by := v_uid;
    else
      new.archived_by := null;
    end if;
    return new;
  end if;

  new.created_at := old.created_at;

  if new.op_number is distinct from old.op_number and not internal.is_clinic_admin() then
    raise insufficient_privilege using message = 'Only administrators can change a patient OP number';
  end if;

  if new.archived_at is not null and old.archived_at is null then
    new.archived_by := v_uid;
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
  else
    new.archived_by := old.archived_by;
  end if;

  return new;
end;
$$;

-- 2) Multi-visit treatment sessions (composite FKs ensure same patient)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'treatments_id_patient_unique'
  ) then
    alter table public.treatments
      add constraint treatments_id_patient_unique unique (id, patient_id);
  end if;
end;
$$;

create table if not exists public.treatment_sessions (
  id uuid primary key default gen_random_uuid(),
  treatment_id uuid not null,
  visit_id uuid not null,
  patient_id uuid not null,
  session_notes text,
  performed_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (treatment_id, visit_id),
  constraint treatment_sessions_treatment_patient_fk
    foreign key (treatment_id, patient_id)
    references public.treatments(id, patient_id)
    on delete restrict,
  constraint treatment_sessions_visit_patient_fk
    foreign key (visit_id, patient_id)
    references public.visits(id, patient_id)
    on delete restrict
);

create index if not exists treatment_sessions_visit_patient_idx
  on public.treatment_sessions (visit_id, patient_id);

alter table public.treatment_sessions enable row level security;
revoke all on public.treatment_sessions from public, anon, authenticated, service_role;
grant select, insert, update on public.treatment_sessions to authenticated;

create policy "Clinic members read treatment_sessions"
  on public.treatment_sessions for select to authenticated
  using ((select internal.is_active_clinic_member()));
create policy "Clinic members insert treatment_sessions"
  on public.treatment_sessions for insert to authenticated
  with check ((select internal.is_active_clinic_member()));
create policy "Clinic members update treatment_sessions"
  on public.treatment_sessions for update to authenticated
  using ((select internal.is_active_clinic_member()))
  with check ((select internal.is_active_clinic_member()));
