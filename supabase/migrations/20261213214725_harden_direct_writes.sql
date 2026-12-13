-- Phase 13.6.2 Batch A: clinical mutation integrity.
-- Appointment create/edit/status transitions move behind SECURITY DEFINER
-- RPCs with staff authorization, row locking and optimistic-version checks
-- (mirroring the previous direct-write adapter semantics). Direct
-- INSERT/UPDATE column grants and write policies for authenticated clients
-- are then revoked on appointments/treatments/treatment_sessions:
-- treatments are created only via save_patient_tx, and treatment-session
-- recording has no live UI path (future session writes need an RPC).

create or replace function public.save_appointment_tx(
  p_patient_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_reason text default null,
  p_notes text default null,
  p_editing_id uuid default null,
  p_expected_updated_at timestamptz default null
) returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.appointments%rowtype;
begin
  if internal.staff_role() is null then
    raise insufficient_privilege using message = 'Active staff access required';
  end if;

  perform 1 from public.patients where id = p_patient_id and archived_at is null for share;
  if not found then
    raise exception 'Patient unavailable' using errcode = 'PT409';
  end if;

  if p_editing_id is not null then
    select * into v_row from public.appointments where id = p_editing_id for update;
    if not found or v_row.patient_id is distinct from p_patient_id then
      raise exception 'Appointment unavailable' using errcode = 'PT409';
    end if;
    if v_row.status <> 'scheduled' then
      raise exception 'Only scheduled appointments can be edited' using errcode = 'PT409';
    end if;
    if p_expected_updated_at is null or v_row.updated_at <> p_expected_updated_at then
      raise exception 'Appointment changed elsewhere' using errcode = 'PT409';
    end if;
    update public.appointments
    set patient_id = p_patient_id,
        start_at = p_start_at,
        end_at = p_end_at,
        reason = p_reason,
        notes = p_notes,
        status = 'scheduled'
    where id = v_row.id
    returning * into v_row;
  else
    insert into public.appointments (patient_id, start_at, end_at, reason, notes, status)
    values (p_patient_id, p_start_at, p_end_at, p_reason, p_notes, 'scheduled')
    returning * into v_row;
  end if;

  return v_row;
end;
$$;

revoke all on function public.save_appointment_tx(uuid, timestamptz, timestamptz, text, text, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.save_appointment_tx(uuid, timestamptz, timestamptz, text, text, uuid, timestamptz)
  to authenticated;

create or replace function public.transition_appointment_status(
  p_appointment_id uuid,
  p_expected_updated_at timestamptz,
  p_status text
) returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.appointments%rowtype;
begin
  if internal.staff_role() is null then
    raise insufficient_privilege using message = 'Active staff access required';
  end if;
  if p_status not in ('completed', 'no_show', 'cancelled') then
    raise exception 'Unsupported appointment transition' using errcode = 'PT409';
  end if;

  select * into v_row from public.appointments where id = p_appointment_id for update;
  if not found or v_row.status <> 'scheduled' or v_row.updated_at <> p_expected_updated_at then
    raise exception 'Appointment changed elsewhere' using errcode = 'PT409';
  end if;

  update public.appointments set status = p_status where id = v_row.id
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.transition_appointment_status(uuid, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.transition_appointment_status(uuid, timestamptz, text)
  to authenticated;

-- Revoke direct client writes; reads (SELECT grants + staff_read policies)
-- are unchanged. Service-role Edge Function writes are unaffected.
revoke INSERT (patient_id, start_at, end_at, reason, notes, status)
  on public.appointments from authenticated;
revoke UPDATE (patient_id, start_at, end_at, reason, notes, status)
  on public.appointments from authenticated;
revoke INSERT (patient_id, visit_id, treatment_type, description, status, treatment_date, estimated_date, tooth_numbers, notes)
  on public.treatments from authenticated;
revoke UPDATE (status) on public.treatments from authenticated;
revoke INSERT (treatment_id, visit_id, patient_id, session_notes, performed_at)
  on public.treatment_sessions from authenticated;

drop policy if exists staff_add on public.appointments;
drop policy if exists staff_edit on public.appointments;
drop policy if exists staff_add on public.treatments;
drop policy if exists staff_edit on public.treatments;
drop policy if exists staff_add on public.treatment_sessions;
