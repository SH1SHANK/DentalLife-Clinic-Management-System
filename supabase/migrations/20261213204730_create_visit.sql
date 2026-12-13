-- Phase 13.6/13.8: record a consultation visit independently of the
-- scheduled-completion path. Covers walk-ins (no appointment) and
-- documenting a visit for an already-completed appointment. A scheduled
-- appointment passed here is completed in the same transaction, matching
-- complete_appointment_with_visit semantics.

create or replace function public.create_visit(
  p_patient_id uuid,
  p_appointment_id uuid default null,
  p_visited_at timestamptz default now(),
  p_chief_complaint text default null,
  p_clinical_findings text default null,
  p_diagnosis text default null,
  p_clinical_notes text default null,
  p_procedures_performed text default null,
  p_consent_details text default null,
  p_finalize boolean default true
) returns public.visits
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_appt public.appointments%rowtype;
  v_visit public.visits%rowtype;
begin
  if internal.staff_role() is null then
    raise insufficient_privilege using message = 'Active staff access required';
  end if;

  perform 1 from public.patients where id = p_patient_id and archived_at is null for share;
  if not found then
    raise exception 'Patient unavailable' using errcode = 'PT409';
  end if;

  if p_appointment_id is not null then
    select * into v_appt from public.appointments where id = p_appointment_id for update;
    if not found or v_appt.patient_id is distinct from p_patient_id then
      raise exception 'Appointment unavailable' using errcode = 'PT409';
    end if;
    if v_appt.status = 'cancelled' then
      raise exception 'Cancelled appointments cannot have a visit' using errcode = 'PT409';
    end if;
    if v_appt.status = 'scheduled' then
      update public.appointments set status = 'completed' where id = v_appt.id;
    end if;
  end if;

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
    p_patient_id,
    p_appointment_id,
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

revoke all on function public.create_visit(uuid, uuid, timestamptz, text, text, text, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.create_visit(uuid, uuid, timestamptz, text, text, text, text, text, text, boolean)
  to authenticated;
