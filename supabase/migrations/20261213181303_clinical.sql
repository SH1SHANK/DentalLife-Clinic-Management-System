-- Single-clinic clinical records. Ordinary reads use PostgREST and staff RLS.
drop function public.search_active_patients(text, text, integer);
drop function public.get_dashboard_snapshot(timestamptz, timestamptz, timestamptz, timestamptz, boolean);
drop function internal.effective_patient_age(date, smallint, date);

-- The case-insensitive, trimmed unique index also guarantees exact uniqueness.
-- Directory substring search uses patients_active_substring_idx, and a visit
-- already has a unique appointment_id. Keep the composite clinical FKs intact.
alter table public.patients
  drop constraint patients_op_number_key,
  drop constraint patients_op_number_not_blank,
  drop constraint patients_full_name_not_blank,
  drop constraint patients_dob_reasonable,
  add constraint patients_dob_reasonable check (
    date_of_birth between date '1900-01-01' and (now() at time zone 'Asia/Kolkata')::date
  );
drop index public.patients_phone_idx, public.patients_active_name_idx,
  public.visits_appointment_patient_idx, public.treatments_worklist_idx;

-- These are historical observations, not editable ages or invented birthdays.
alter table public.patients rename column age_years to legacy_age_years;
alter table public.patients rename column age_recorded_at to legacy_age_recorded_at;

-- Record each accepted medical-record revision once. The audit primary key
-- doubles as the operation key: a lost response can be replayed even after
-- another edit, without retaining a second copy of the patient or treatments.
-- Import any last-save receipts from the preceding migration without rewriting
-- the original events. A duplicate operation UUID must stop this cutover.
insert into internal.audit_logs (id, actor_id, actor_role, action, entity_type, entity_id, occurred_at, metadata)
select p.last_save_id, event.actor_id, event.actor_role, 'patient_saved', 'patients', p.id::text,
       coalesce(event.occurred_at, p.updated_at),
       jsonb_build_object('hash', p.last_save_hash, 'revision', coalesce((event.metadata->>'revision')::bigint, p.revision))
from public.patients p
left join internal.audit_logs event on event.entity_type = 'patients' and event.entity_id = p.id::text
  and event.action in ('patient_created', 'patient_updated')
  and event.metadata->>'operation_id' = p.last_save_id::text
where p.last_save_id is not null;
alter table public.patients drop column last_save_id, drop column last_save_hash;

-- One trigger owns normalization, revision increments and archive history.
drop trigger patients_bump_revision on public.patients;
drop function internal.bump_patient_revision();
create or replace function internal.normalize_and_audit_patient()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.op_number := btrim(new.op_number);
  new.full_name := btrim(new.full_name);
  new.email := lower(nullif(btrim(new.email), ''));
  new.phone := nullif(btrim(new.phone), '');
  new.phone_secondary := nullif(btrim(new.phone_secondary), '');
  new.address := nullif(btrim(new.address), '');
  new.medical_alerts := nullif(btrim(new.medical_alerts), '');
  new.general_notes := nullif(btrim(new.general_notes), '');
  if tg_op = 'INSERT' then
    new.archived_by := case when new.archived_at is not null then auth.uid() end;
    return new;
  end if;

  new.created_at := old.created_at;
  new.revision := old.revision + 1;
  if new.op_number is distinct from old.op_number
     and coalesce(internal.staff_role(), '') not in ('admin', 'super_admin') then
    raise insufficient_privilege using message = 'Only administrators can change a patient OP number';
  end if;
  if (new.archived_at is null) <> (old.archived_at is null) then
    new.archived_by := case when new.archived_at is not null then auth.uid() end;
    perform internal.log_audit_event(auth.uid(), internal.staff_role(),
      case when new.archived_at is null then 'patient_restored' else 'patient_archived' end,
      'patients', new.id::text);
  else
    new.archived_by := old.archived_by;
  end if;
  return new;
end;
$$;

create or replace function public.save_patient_tx(
  p_operation_id uuid, p_input jsonb, p_patient_id uuid default null,
  p_expected_revision bigint default null, p_treatments jsonb default '[]'::jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor_role text := internal.staff_role();
  patient public.patients;
  receipt internal.audit_logs;
  fingerprint text;
  op text := btrim(p_input->>'op_number');
  dob date;
  owner_record record;
begin
  if actor_role is null then raise insufficient_privilege; end if;
  if p_operation_id is null or jsonb_typeof(p_input) is distinct from 'object'
    or jsonb_typeof(p_treatments) is distinct from 'array' then
    raise invalid_parameter_value using message = 'Invalid patient save request';
  end if;

  -- Serialize only duplicate submissions, including simultaneous registrations
  -- where no patient row exists yet. Retain the previous checksum format.
  perform pg_advisory_xact_lock(hashtextextended(p_operation_id::text, 0));
  fingerprint := md5(jsonb_build_object('patient_id', p_patient_id, 'expected_revision', p_expected_revision,
                                        'input', p_input, 'treatments', p_treatments)::text);
  select * into receipt from internal.audit_logs where id = p_operation_id;
  if found then
    if receipt.entity_type <> 'patients' or receipt.action <> 'patient_saved'
       or receipt.metadata->>'hash' is distinct from fingerprint
       or (receipt.actor_id is not null and receipt.actor_id <> auth.uid()) then
      return jsonb_build_object('outcome', 'operation_conflict', 'message', 'Review the latest patient before saving again.');
    end if;
    return jsonb_build_object('outcome', 'ok', 'patient_id', receipt.entity_id,
      'revision', receipt.metadata->'revision', 'treatments', jsonb_array_length(p_treatments));
  end if;

  if nullif(op, '') is null or char_length(op) > 40 then
    return jsonb_build_object('outcome', 'validation', 'field', 'op_number', 'message', 'Enter an OP number of up to 40 characters.');
  elsif coalesce(char_length(btrim(p_input->>'full_name')), 0) not between 1 and 120 then
    return jsonb_build_object('outcome', 'validation', 'field', 'full_name', 'message', 'Enter a patient name of up to 120 characters.');
  elsif nullif(btrim(p_input->>'phone'), '') is null then
    return jsonb_build_object('outcome', 'validation', 'field', 'phone', 'message', 'Enter a phone number.');
  elsif not (p_input ? 'date_of_birth') or p_input ? 'age_years' then
    return jsonb_build_object('outcome', 'validation', 'field', 'date_of_birth', 'message', 'Refresh the patient form to enter a date of birth.');
  end if;
  dob := nullif(p_input->>'date_of_birth', '')::date;
  if dob not between date '1900-01-01' and (now() at time zone 'Asia/Kolkata')::date then
    return jsonb_build_object('outcome', 'validation', 'field', 'date_of_birth', 'message', 'Enter a valid date of birth, no later than today.');
  end if;

  if p_patient_id is not null then
    select * into patient from public.patients where id = p_patient_id for update;
    if not found then
      return jsonb_build_object('outcome', 'not_found');
    elsif patient.archived_at is not null then
      return jsonb_build_object('outcome', 'validation', 'field', 'archive', 'message', 'Restore this patient before editing.');
    elsif patient.revision is distinct from p_expected_revision then
      return jsonb_build_object('outcome', 'conflict', 'current_revision', patient.revision, 'current', to_jsonb(patient));
    elsif op <> patient.op_number and actor_role not in ('admin', 'super_admin') then
      return jsonb_build_object('outcome', 'forbidden', 'message', 'Only administrators can change a patient OP number.');
    end if;
  end if;

  -- Only these fields are editable. In particular, no legacy age, revision,
  -- archive or author value can be supplied by a client.
  begin
    if p_patient_id is null then
      insert into public.patients (id, created_at, op_number, full_name, date_of_birth, sex, phone,
        phone_secondary, email, address, blood_group, medical_alerts, general_notes)
      values (p_operation_id, coalesce((p_input->>'created_at')::timestamptz, now()), op,
        p_input->>'full_name', dob, p_input->>'sex', p_input->>'phone', p_input->>'phone_secondary',
        p_input->>'email', p_input->>'address', p_input->>'blood_group', p_input->>'medical_alerts',
        p_input->>'general_notes') returning * into patient;
    else
      update public.patients set op_number = op, full_name = p_input->>'full_name', date_of_birth = dob,
        sex = p_input->>'sex', phone = p_input->>'phone', phone_secondary = p_input->>'phone_secondary',
        email = p_input->>'email', address = p_input->>'address', blood_group = p_input->>'blood_group',
        medical_alerts = p_input->>'medical_alerts', general_notes = p_input->>'general_notes'
      where id = p_patient_id returning * into patient;
    end if;
  exception when unique_violation then
    select id, full_name, archived_at is not null as archived into owner_record
    from public.patients where lower(btrim(op_number)) = lower(op) and id is distinct from p_patient_id;
    if not found then raise; end if;
    return jsonb_build_object('outcome', 'op_conflict', 'op_owner', to_jsonb(owner_record));
  end;

  -- Composite (visit_id, patient_id) FK rejects a visit from another chart.
  insert into public.treatments (patient_id, visit_id, treatment_type, description, status, treatment_date, tooth_numbers)
  select patient.id, t.visit_id, btrim(t.treatment_type), nullif(btrim(t.description), ''),
         coalesce(t.status, 'completed'), t.treatment_date, t.tooth_numbers
  from jsonb_to_recordset(p_treatments) as t(visit_id uuid, treatment_type text, description text,
                                              status text, treatment_date date, tooth_numbers text[]);

  insert into internal.audit_logs (id, actor_id, actor_role, action, entity_type, entity_id, metadata)
  values (p_operation_id, auth.uid(), actor_role, 'patient_saved', 'patients', patient.id::text,
          jsonb_build_object('revision', patient.revision, 'hash', fingerprint));
  return jsonb_build_object('outcome', 'ok', 'patient_id', patient.id,
    'revision', patient.revision, 'treatments', jsonb_array_length(p_treatments));
exception
  when invalid_datetime_format or datetime_field_overflow then
    return jsonb_build_object('outcome', 'validation', 'field', 'date', 'message', 'Check the patient and treatment dates.');
  when check_violation or invalid_text_representation or not_null_violation or foreign_key_violation then
    return jsonb_build_object('outcome', 'validation', 'field', 'patient', 'message', 'Check the patient details and selected treatments.');
end;
$$;

-- A revision-checked archive or restore and its audit entry commit together.
create or replace function public.set_patient_archived_tx(p_patient_id uuid, p_expected_revision bigint, p_archived boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_revision bigint;
  archived boolean;
begin
  if internal.staff_role() is null then raise insufficient_privilege; end if;
  if p_expected_revision is null or p_archived is null then raise invalid_parameter_value; end if;
  select revision, archived_at is not null into current_revision, archived
  from public.patients where id = p_patient_id for update;
  if not found then return jsonb_build_object('outcome', 'not_found'); end if;
  if archived <> p_archived then
    if current_revision <> p_expected_revision then
      return jsonb_build_object('outcome', 'conflict', 'current_revision', current_revision);
    end if;
    update public.patients set archived_at = case when p_archived then now() end
    where id = p_patient_id returning revision into current_revision;
  end if;
  return jsonb_build_object('outcome', 'ok', 'revision', current_revision, 'archived', p_archived);
end;
$$;

-- Only historical visit snapshots are readable, never other staff/security
-- events. The existing audit_logs_entity_idx serves this lookup as well.
drop function public.visit_history(uuid);
drop index internal.clinical_history;
create policy staff_read_visit_amendments on internal.audit_logs for select to authenticated
  using (entity_type = 'visits' and action = 'clinical_revision' and (select internal.staff_role()) is not null);
grant select (action, entity_type, entity_id, metadata) on internal.audit_logs to authenticated;
create view public.visit_amendments with (security_invoker = true) as
  select metadata->>'id' as id, entity_id as visit_id, metadata->>'patient_id' as patient_id,
         (metadata->>'revision_number')::integer as revision_number, metadata->'previous_data' as previous_data,
         metadata->>'amendment_reason' as amendment_reason, metadata->>'amended_by' as amended_by,
         metadata->>'amended_at' as amended_at
  from internal.audit_logs where entity_type = 'visits' and action = 'clinical_revision';
revoke all on public.visit_amendments from public, anon, authenticated;
grant select on public.visit_amendments to authenticated;

-- Never grant direct writes to visits: only completion and reasoned amendment
-- may change them. Serialize revisions on the visit, not the whole clinic.
create or replace function public.amend_visit(
  p_visit_id uuid, p_chief_complaint text default null, p_clinical_findings text default null,
  p_diagnosis text default null, p_clinical_notes text default null, p_procedures_performed text default null,
  p_consent_details text default null, p_reason text default null
) returns public.visits language plpgsql security definer set search_path = '' as $$
declare
  actor_role text := internal.staff_role();
  original public.visits;
  amended public.visits;
  next_revision integer;
begin
  if actor_role is null then raise insufficient_privilege; end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 3 then
    raise exception 'An amendment reason (at least 3 characters) is required';
  end if;
  select * into strict original from public.visits where id = p_visit_id for update;
  select coalesce(max((metadata->>'revision_number')::integer), 0) + 1 into next_revision
  from internal.audit_logs where entity_type = 'visits' and entity_id = p_visit_id::text and action = 'clinical_revision';

  perform set_config('dentallife.allow_visit_amendment', 'on', true);
  update public.visits set chief_complaint = coalesce(p_chief_complaint, chief_complaint),
    clinical_findings = coalesce(p_clinical_findings, clinical_findings), diagnosis = coalesce(p_diagnosis, diagnosis),
    clinical_notes = coalesce(p_clinical_notes, clinical_notes), procedures_performed = coalesce(p_procedures_performed, procedures_performed),
    consent_details = coalesce(p_consent_details, consent_details), finalized_at = coalesce(finalized_at, now()),
    amended_at = now(), amended_by = auth.uid(), amendment_reason = btrim(p_reason)
  where id = p_visit_id returning * into amended;
  perform set_config('dentallife.allow_visit_amendment', 'off', true);

  perform internal.log_audit_event(auth.uid(), actor_role, 'clinical_revision', 'visits', p_visit_id::text,
    jsonb_build_object('id', gen_random_uuid(), 'visit_id', p_visit_id, 'patient_id', original.patient_id,
      'amended_by', amended.amended_by, 'amended_at', amended.amended_at, 'amendment_reason', amended.amendment_reason,
      'previous_data', to_jsonb(original), 'revision_number', next_revision));
  return amended;
end;
$$;

-- Sessions retain each multi-visit treatment link. Only append for active
-- patients; the existing two composite FKs enforce a single patient identity.
alter policy staff_add on public.treatment_sessions with check (
  (select internal.staff_role()) is not null and exists (
    select 1 from public.patients p where p.id = treatment_sessions.patient_id and p.archived_at is null
  )
);
notify pgrst, 'reload schema';
