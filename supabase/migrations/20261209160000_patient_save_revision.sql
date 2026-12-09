-- Phase 7.1: Transactional patient persistence, durable operation ids and
-- optimistic concurrency control.
--
-- Design:
--   * patients.revision is database-managed. A BEFORE UPDATE trigger always
--     increments it, so no write path can preserve a stale revision.
--   * Direct INSERT/UPDATE on public.patients is revoked from `authenticated`.
--     The only write paths are SECURITY DEFINER RPCs declared below, which
--     re-check membership, OP-number permissions, archive state and revision.
--   * internal.patient_save_operations records a durable operation id. A retry
--     with the same id and payload replays the recorded outcome; the same id
--     with a different payload is rejected.

-- 1) Database-managed revision -------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'patients' and column_name = 'revision'
  ) then
    alter table public.patients add column revision bigint not null default 1;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'patients_revision_positive'
  ) then
    alter table public.patients
      add constraint patients_revision_positive check (revision > 0);
  end if;
end;
$$;

create or replace function internal.bump_patient_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  return new;
end;
$$;

revoke execute on function internal.bump_patient_revision() from public, anon, authenticated;

drop trigger if exists patients_bump_revision on public.patients;
create trigger patients_bump_revision
  before update on public.patients
  for each row execute function internal.bump_patient_revision();

-- 2) Durable operation store ---------------------------------------------------
create table if not exists internal.patient_save_operations (
  operation_id uuid primary key,
  payload_hash text not null,
  patient_id uuid references public.patients(id) on delete cascade,
  completed boolean not null default false,
  response jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table internal.patient_save_operations enable row level security;
revoke all on internal.patient_save_operations from public, anon, authenticated;

create index if not exists patient_save_operations_patient_idx
  on internal.patient_save_operations (patient_id, created_at desc);

-- 3) Make the RPCs the only write path -----------------------------------------
revoke insert, update on public.patients from authenticated;

-- 4) Transactional save --------------------------------------------------------
create or replace function public.save_patient_tx(
  p_operation_id uuid,
  p_input jsonb,
  p_patient_id uuid default null,
  p_expected_revision bigint default null,
  p_treatments jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := case
    when internal.is_super_admin() then 'super_admin'
    when internal.is_clinic_admin() then 'admin'
    else 'staff'
  end;
  v_payload jsonb;
  v_hash text;
  v_claim internal.patient_save_operations%rowtype;
  v_patient public.patients%rowtype;
  v_op_owner public.patients%rowtype;
  v_patient_id uuid;
  v_revision bigint;
  v_op text := btrim(coalesce(p_input->>'op_number', ''));
  v_name text := btrim(coalesce(p_input->>'full_name', ''));
  v_phone text := btrim(coalesce(p_input->>'phone', ''));
  v_age_text text := btrim(coalesce(p_input->>'age_years', ''));
  v_age smallint;
  v_sex text := nullif(btrim(coalesce(p_input->>'sex', '')), '');
  v_blood text := nullif(btrim(coalesce(p_input->>'blood_group', '')), '');
  v_email text := lower(nullif(btrim(coalesce(p_input->>'email', '')), ''));
  v_treatments jsonb := coalesce(p_treatments, '[]'::jsonb);
  v_treatment jsonb;
  v_treatments_count integer := 0;
  v_response jsonb;
  v_op_owner_json jsonb;
begin
  if not internal.is_active_clinic_member() then
    raise insufficient_privilege using message = 'Active clinic membership required';
  end if;
  if p_operation_id is null then
    raise exception 'Operation identifier is required' using errcode = '22023';
  end if;
  if p_input is null or jsonb_typeof(p_input) <> 'object' then
    raise exception 'Patient payload must be an object' using errcode = '22023';
  end if;
  if jsonb_typeof(v_treatments) <> 'array' then
    raise exception 'Treatments payload must be an array' using errcode = '22023';
  end if;

  v_payload := jsonb_build_object(
    'patient_id', p_patient_id,
    'expected_revision', p_expected_revision,
    'input', p_input,
    'treatments', v_treatments
  );
  v_hash := md5(v_payload::text);

  -- Claim or replay the operation. The claim row is committed with the same
  -- transaction as the writes, so a rolled-back attempt can be retried.
  insert into internal.patient_save_operations (operation_id, payload_hash)
  values (p_operation_id, v_hash)
  on conflict (operation_id) do nothing;

  select * into v_claim
  from internal.patient_save_operations
  where operation_id = p_operation_id
  for update;

  if v_claim.payload_hash <> v_hash then
    return jsonb_build_object(
      'outcome', 'operation_conflict',
      'message', 'This operation identifier was already used with a different payload.'
    );
  end if;
  if v_claim.completed then
    return v_claim.response;
  end if;

  -- Typed validation (constraints and triggers remain the backstop).
  if v_op = '' then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'op_number', 'message', 'Enter OP number, e.g. 2026-0418.');
  elsif v_name = '' then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'full_name', 'message', 'Enter patient name.');
  elsif v_phone = '' then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'phone', 'message', 'Enter a phone number.');
  elsif v_age_text <> '' and v_age_text !~ '^[0-9]{1,3}$' then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'age_years', 'message', 'Enter age between 0 and 125.');
  elsif v_age_text ~ '^[0-9]{1,3}$' and v_age_text::integer > 125 then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'age_years', 'message', 'Enter age between 0 and 125.');
  elsif v_sex is not null and v_sex not in ('Male', 'Female', 'Other') then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'sex', 'message', 'Choose a valid sex.');
  elsif v_blood is not null and v_blood not in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown') then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'blood_group', 'message', 'Choose a valid blood group.');
  elsif v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'email', 'message', 'Enter a valid email address.');
  end if;

  if v_response is null then
    for v_treatment in select value from jsonb_array_elements(v_treatments) loop
      if jsonb_typeof(v_treatment) <> 'object'
        or btrim(coalesce(v_treatment->>'treatment_type', '')) = '' then
        v_response := jsonb_build_object('outcome', 'validation', 'field', 'treatments', 'message', 'Each treatment needs a type.');
        exit;
      end if;
      if coalesce(v_treatment->>'status', 'completed') not in ('planned', 'in_progress', 'completed') then
        v_response := jsonb_build_object('outcome', 'validation', 'field', 'treatments', 'message', 'Unsupported treatment status.');
        exit;
      end if;
      if nullif(v_treatment->>'visit_id', '') is not null
        and (v_treatment->>'visit_id') !~ '^[0-9a-fA-F-]{36}$' then
        v_response := jsonb_build_object('outcome', 'validation', 'field', 'treatments', 'message', 'Invalid treatment visit.');
        exit;
      end if;
      if nullif(v_treatment->>'visit_id', '') is not null and not exists (
        select 1 from public.visits v
        where v.id = (v_treatment->>'visit_id')::uuid
          and v.patient_id = p_patient_id
      ) then
        v_response := jsonb_build_object('outcome', 'validation', 'field', 'treatments', 'message', 'Treatment visit does not belong to this patient.');
        exit;
      end if;
    end loop;
  end if;

  if v_response is null and p_patient_id is null then
    select * into v_op_owner
    from public.patients p
    where lower(btrim(p.op_number)) = lower(v_op)
    limit 1;
    if found then
      v_response := jsonb_build_object(
        'outcome', 'op_conflict',
        'op_owner', jsonb_build_object(
          'id', v_op_owner.id,
          'full_name', v_op_owner.full_name,
          'archived', v_op_owner.archived_at is not null
        )
      );
    end if;
  end if;

  if v_response is null and p_patient_id is not null then
    select * into v_patient
    from public.patients p
    where p.id = p_patient_id
    for update;

    if not found then
      v_response := jsonb_build_object('outcome', 'not_found', 'message', 'Patient not found.');
    elsif p_expected_revision is null then
      v_response := jsonb_build_object('outcome', 'validation', 'field', 'revision', 'message', 'Expected revision is required for updates.');
    elsif v_patient.revision <> p_expected_revision then
      v_response := jsonb_build_object(
        'outcome', 'conflict',
        'current_revision', v_patient.revision,
        'current', jsonb_build_object(
          'op_number', v_patient.op_number,
          'full_name', v_patient.full_name,
          'age_years', v_patient.age_years,
          'sex', v_patient.sex,
          'phone', v_patient.phone,
          'phone_secondary', v_patient.phone_secondary,
          'email', v_patient.email,
          'address', v_patient.address,
          'blood_group', v_patient.blood_group,
          'medical_alerts', v_patient.medical_alerts,
          'general_notes', v_patient.general_notes,
          'archived_at', v_patient.archived_at,
          'created_at', v_patient.created_at
        )
      );
    elsif v_patient.archived_at is not null then
      v_response := jsonb_build_object('outcome', 'validation', 'field', 'archive', 'message', 'Archived patients cannot be edited. Restore the patient first.');
    elsif v_op <> btrim(v_patient.op_number) and not internal.is_clinic_admin() then
      v_response := jsonb_build_object('outcome', 'forbidden', 'message', 'Only administrators can change a patient OP number.');
    else
      select * into v_op_owner
      from public.patients p
      where lower(btrim(p.op_number)) = lower(v_op)
        and p.id <> p_patient_id
      limit 1;
      if found then
        v_response := jsonb_build_object(
          'outcome', 'op_conflict',
          'op_owner', jsonb_build_object(
            'id', v_op_owner.id,
            'full_name', v_op_owner.full_name,
            'archived', v_op_owner.archived_at is not null
          )
        );
      end if;
    end if;
  end if;

  if v_response is not null then
    update internal.patient_save_operations
    set completed = true,
        response = v_response
    where operation_id = p_operation_id;
    return v_response;
  end if;

  if v_age_text <> '' then
    v_age := v_age_text::smallint;
  else
    v_age := null;
  end if;

  begin
    if p_patient_id is null then
      insert into public.patients (
        created_at, op_number, full_name, age_years, sex, phone, phone_secondary,
        email, address, blood_group, medical_alerts, general_notes
      ) values (
        coalesce((p_input->>'created_at')::timestamptz, now()),
        v_op, v_name, v_age, v_sex, v_phone,
        nullif(btrim(coalesce(p_input->>'phone_secondary', '')), ''),
        v_email,
        nullif(btrim(coalesce(p_input->>'address', '')), ''),
        v_blood,
        nullif(btrim(coalesce(p_input->>'medical_alerts', '')), ''),
        nullif(btrim(coalesce(p_input->>'general_notes', '')), '')
      )
      returning id, revision into v_patient_id, v_revision;
    else
      update public.patients p
      set op_number = v_op,
          full_name = v_name,
          age_years = v_age,
          sex = v_sex,
          phone = v_phone,
          phone_secondary = nullif(btrim(coalesce(p_input->>'phone_secondary', '')), ''),
          email = v_email,
          address = nullif(btrim(coalesce(p_input->>'address', '')), ''),
          blood_group = v_blood,
          medical_alerts = nullif(btrim(coalesce(p_input->>'medical_alerts', '')), ''),
          general_notes = nullif(btrim(coalesce(p_input->>'general_notes', '')), '')
      where p.id = p_patient_id
      returning p.id, p.revision into v_patient_id, v_revision;
    end if;
  exception when unique_violation then
    select * into v_op_owner
    from public.patients p
    where lower(btrim(p.op_number)) = lower(v_op)
    limit 1;
    v_response := jsonb_build_object(
      'outcome', 'op_conflict',
      'op_owner', jsonb_build_object(
        'id', v_op_owner.id,
        'full_name', v_op_owner.full_name,
        'archived', v_op_owner.archived_at is not null
      )
    );
    update internal.patient_save_operations
    set completed = true,
        response = v_response
    where operation_id = p_operation_id;
    return v_response;
  end;

  for v_treatment in select value from jsonb_array_elements(v_treatments) loop
    insert into public.treatments (
      patient_id, visit_id, treatment_type, description, status,
      treatment_date, tooth_numbers
    ) values (
      v_patient_id,
      nullif(v_treatment->>'visit_id', '')::uuid,
      btrim(v_treatment->>'treatment_type'),
      nullif(btrim(coalesce(v_treatment->>'description', '')), ''),
      coalesce(v_treatment->>'status', 'completed'),
      nullif(v_treatment->>'treatment_date', '')::date,
      case
        when jsonb_typeof(v_treatment->'tooth_numbers') = 'array'
          then array(select jsonb_array_elements_text(v_treatment->'tooth_numbers'))
        else null
      end
    );
    v_treatments_count := v_treatments_count + 1;
  end loop;

  perform internal.log_audit_event(
    v_uid,
    v_role,
    case when p_patient_id is null then 'patient_created' else 'patient_updated' end,
    'patients',
    v_patient_id::text,
    jsonb_build_object(
      'revision', v_revision,
      'treatments', v_treatments_count,
      'operation_id', p_operation_id
    )
  );

  v_response := jsonb_build_object(
    'outcome', 'ok',
    'patient_id', v_patient_id,
    'revision', v_revision,
    'treatments', v_treatments_count
  );

  update internal.patient_save_operations
  set completed = true,
      patient_id = v_patient_id,
      response = v_response
  where operation_id = p_operation_id;

  return v_response;
end;
$$;

revoke execute on function public.save_patient_tx(uuid, jsonb, uuid, bigint, jsonb) from public, anon;
grant execute on function public.save_patient_tx(uuid, jsonb, uuid, bigint, jsonb) to authenticated;

-- 5) Archive / restore through the same concurrency contract -------------------
create or replace function public.set_patient_archived_tx(
  p_patient_id uuid,
  p_expected_revision bigint,
  p_archived boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := case
    when internal.is_super_admin() then 'super_admin'
    when internal.is_clinic_admin() then 'admin'
    else 'staff'
  end;
  v_patient public.patients%rowtype;
  v_revision bigint;
begin
  if not internal.is_active_clinic_member() then
    raise insufficient_privilege using message = 'Active clinic membership required';
  end if;
  if p_patient_id is null or p_archived is null then
    raise exception 'Patient and archive target are required' using errcode = '22023';
  end if;

  select * into v_patient
  from public.patients p
  where p.id = p_patient_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found', 'message', 'Patient not found.');
  end if;
  if p_expected_revision is null then
    return jsonb_build_object('outcome', 'validation', 'field', 'revision', 'message', 'Expected revision is required.');
  end if;

  if (v_patient.archived_at is not null) = p_archived then
    -- Idempotent no-op; still reports the current revision so a stale caller
    -- can refetch.
    return jsonb_build_object(
      'outcome', 'ok',
      'patient_id', v_patient.id,
      'revision', v_patient.revision,
      'archived', p_archived,
      'unchanged', true
    );
  end if;
  if v_patient.revision <> p_expected_revision then
    return jsonb_build_object(
      'outcome', 'conflict',
      'current_revision', v_patient.revision,
      'current', jsonb_build_object(
        'op_number', v_patient.op_number,
        'full_name', v_patient.full_name,
        'medical_alerts', v_patient.medical_alerts,
        'general_notes', v_patient.general_notes,
        'archived_at', v_patient.archived_at,
        'created_at', v_patient.created_at
      )
    );
  end if;

  update public.patients
  set archived_at = case when p_archived then now() else null end
  where id = p_patient_id
  returning revision into v_revision;

  return jsonb_build_object(
    'outcome', 'ok',
    'patient_id', p_patient_id,
    'revision', v_revision,
    'archived', p_archived
  );
end;
$$;

revoke execute on function public.set_patient_archived_tx(uuid, bigint, boolean) from public, anon;
grant execute on function public.set_patient_archived_tx(uuid, bigint, boolean) to authenticated;
