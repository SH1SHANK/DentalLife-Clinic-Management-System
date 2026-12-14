-- Production readiness Pass II (WS3.1): enforce clinic hours at the
-- database boundary.
--
-- Before this migration, opening hours, working days and slot-interval
-- alignment were enforced only in the frontend (validateAppointmentSlot).
-- Any direct RPC caller (e.g. a staff session token used outside the UI)
-- could book appointments outside clinic hours. The appointment trigger
-- now validates scheduled appointments against public.clinic_settings:
-- same clinic day (Asia/Kolkata), a working day, within opening/closing
-- times, and aligned to the configured slot interval from opening time.
-- allow_out_of_hours=true is the deliberate break-glass bypass.
--
-- Scope notes:
-- - INSERTs of scheduled appointments are always validated.
-- - UPDATEs are validated only when start/end times change (notes/status
--   edits and reinstatements of historical rows are untouched), and only
--   when the resulting status is 'scheduled'.
-- - Changing clinic settings never rewrites historical appointments.
--
-- Prepared and verified against the isolated local stack in Pass II.
-- NOT applied to the primary database in this pass (release-window
-- migration, together with its release). Apply via Supabase CLI
-- (`supabase migration up`, linked) so the recorded version matches
-- this filename, or via MCP and rename the file to the returned version.
create or replace function internal.enforce_appointment_invariants()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_settings public.clinic_settings%rowtype;
  v_start timestamp;
  v_end timestamp;
  v_open_min integer;
  v_close_min integer;
  v_start_min integer;
  v_end_min integer;
  v_check boolean := false;
begin
  -- Clinic-hours validation (Asia/Kolkata). INSERTs always; UPDATEs only
  -- when start/end times change (see file header scope notes).
  if tg_op = 'INSERT' then
    v_check := true;
  elsif new.start_at is distinct from old.start_at or new.end_at is distinct from old.end_at then
    v_check := true;
  end if;
  select * into v_settings from public.clinic_settings where id;
  if v_check and found and not v_settings.allow_out_of_hours and new.status = 'scheduled' then
    v_start := new.start_at at time zone 'Asia/Kolkata';
    v_end := new.end_at at time zone 'Asia/Kolkata';
    if v_start::date is distinct from v_end::date then
      raise exception 'Appointment must start and end on the same clinic day' using errcode = 'PT409';
    end if;
    if not ((extract(isodow from v_start)::smallint) = any (v_settings.working_days)) then
      raise exception 'The clinic is closed on this day' using errcode = 'PT409';
    end if;
    v_open_min := (extract(hour from v_settings.opening_time) * 60 + extract(minute from v_settings.opening_time))::integer;
    v_close_min := (extract(hour from v_settings.closing_time) * 60 + extract(minute from v_settings.closing_time))::integer;
    v_start_min := (extract(hour from v_start) * 60 + extract(minute from v_start))::integer;
    v_end_min := (extract(hour from v_end) * 60 + extract(minute from v_end))::integer;
    if v_start_min < v_open_min or v_end_min > v_close_min or v_end_min <= v_start_min then
      raise exception 'Appointment is outside clinic hours' using errcode = 'PT409';
    end if;
    if ((v_start_min - v_open_min) % v_settings.slot_interval_minutes) <> 0
       or ((v_end_min - v_open_min) % v_settings.slot_interval_minutes) <> 0 then
      raise exception 'Appointment times must align to the scheduling interval' using errcode = 'PT409';
    end if;
  end if;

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
$function$;
