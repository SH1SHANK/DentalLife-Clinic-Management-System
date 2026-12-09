-- Phase 7.1: Durable patient-file lifecycle, deletion queue and Storage policy
-- hardening.
--
-- Lifecycle:
--   reserved -> staged -> finalized -> archived
--        \         \          \         \
--         +---------+----------+---------+--> deletion_pending -> (worker deletes metadata)
--
-- Only SECURITY DEFINER RPCs write public.patient_files. Clients never delete
-- Storage objects; they record a deletion request. A service-side worker claims
-- the request with a lease, removes the object through the Storage API and then
-- completes the metadata deletion.

-- 1) Lifecycle columns and constraints ----------------------------------------
do $$
begin
  alter table public.patient_files
    add column if not exists reserved_at timestamptz,
    add column if not exists staged_at timestamptz,
    add column if not exists operation_id uuid;

  alter table public.patient_files
    drop constraint if exists patient_files_upload_status_check,
    add constraint patient_files_upload_status_check
      check (upload_status in ('reserved', 'staged', 'finalized', 'archived', 'deletion_pending'));
end;
$$;

update public.patient_files
set reserved_at = coalesce(reserved_at, created_at)
where reserved_at is null;

update public.patient_files
set staged_at = coalesce(staged_at, created_at)
where upload_status in ('staged', 'finalized', 'archived') and staged_at is null;

create unique index if not exists patient_files_operation_unique
  on public.patient_files (uploaded_by, operation_id)
  where operation_id is not null;

-- 2) Lifecycle invariant trigger (backstop for the RPCs) ----------------------
create or replace function internal.enforce_patient_file_invariants()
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
      raise exception 'Cannot attach files to an archived patient';
    end if;

    new.uploaded_by := v_uid;

    if new.storage_path !~* ('^' || new.patient_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf)$') then
      raise exception 'Invalid patient file storage path';
    end if;

    if new.upload_status not in ('reserved', 'finalized') then
      raise exception 'New patient files must start reserved or finalized';
    end if;

    new.reserved_at := coalesce(new.reserved_at, now());
    if new.upload_status = 'finalized' then
      new.finalized_at := coalesce(new.finalized_at, now());
    else
      new.finalized_at := null;
    end if;
    new.archived_at := null;
    new.archived_by := null;
    return new;
  end if;

  new.created_at := old.created_at;
  new.uploaded_by := old.uploaded_by;
  new.patient_id := old.patient_id;
  new.storage_path := old.storage_path;
  new.reserved_at := old.reserved_at;

  if new.upload_status = old.upload_status then
    -- Metadata edits (description/visit) are allowed before finalization.
    if old.upload_status in ('finalized', 'archived', 'deletion_pending') then
      if new.description is distinct from old.description
        or new.visit_id is distinct from old.visit_id
        or new.category is distinct from old.category then
        raise insufficient_privilege using message = 'Finalized clinical files are immutable';
      end if;
    end if;
    return new;
  end if;

  if not (
    (old.upload_status = 'reserved' and new.upload_status in ('staged', 'finalized', 'deletion_pending'))
    or (old.upload_status = 'staged' and new.upload_status in ('finalized', 'deletion_pending'))
    or (old.upload_status = 'finalized' and new.upload_status in ('archived', 'deletion_pending'))
    or (old.upload_status = 'archived' and new.upload_status = 'deletion_pending')
  ) then
    raise exception 'Illegal patient file transition: % -> %', old.upload_status, new.upload_status;
  end if;

  if new.upload_status = 'staged' then
    new.staged_at := coalesce(new.staged_at, now());
  elsif new.upload_status = 'finalized' then
    new.staged_at := coalesce(new.staged_at, now());
    new.finalized_at := coalesce(new.finalized_at, now());
  elsif new.upload_status = 'archived' then
    new.archived_at := coalesce(new.archived_at, now());
    new.archived_by := coalesce(new.archived_by, v_uid);
  end if;

  return new;
end;
$$;

revoke execute on function internal.enforce_patient_file_invariants() from public, anon, authenticated;

-- 3) Visibility helper used by RLS and Storage policies ----------------------
create or replace function internal.can_read_patient_file(
  p_status text,
  p_uploaded_by uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when internal.is_clinic_admin() then
      p_status in ('reserved', 'staged', 'finalized', 'archived', 'deletion_pending')
    when p_uploaded_by = (select auth.uid()) then
      p_status in ('reserved', 'staged', 'finalized')
    else
      p_status = 'finalized'
  end;
$$;

revoke execute on function internal.can_read_patient_file(text, uuid) from public, anon;
grant execute on function internal.can_read_patient_file(text, uuid) to authenticated;

create or replace function internal.patient_file_extension(p_mime text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_mime
    when 'image/jpeg' then 'jpg'
    when 'image/png' then 'png'
    when 'image/webp' then 'webp'
    when 'application/pdf' then 'pdf'
    else null
  end;
$$;

revoke execute on function internal.patient_file_extension(text) from public, anon, authenticated;

-- 4) Reservation and finalization RPCs ---------------------------------------
create or replace function public.reserve_patient_file(
  p_operation_id uuid,
  p_patient_id uuid,
  p_category text,
  p_original_file_name text,
  p_mime_type text,
  p_declared_size bigint,
  p_description text default null,
  p_visit_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ext text := internal.patient_file_extension(p_mime_type);
  v_file_id uuid := gen_random_uuid();
  v_path text;
  v_name text := btrim(coalesce(p_original_file_name, ''));
  v_existing public.patient_files%rowtype;
begin
  if not internal.is_active_clinic_member() then
    raise insufficient_privilege using message = 'Active clinic membership required';
  end if;
  if p_operation_id is null then
    raise exception 'Operation identifier is required' using errcode = '22023';
  end if;
  if p_category not in ('clinical_photo', 'xray', 'document', 'other') then
    return jsonb_build_object('outcome', 'validation', 'field', 'category', 'message', 'Unsupported file category.');
  end if;
  if v_ext is null then
    return jsonb_build_object('outcome', 'validation', 'field', 'mime_type', 'message', 'Files must be JPEG, PNG, WebP or PDF.');
  end if;
  if coalesce(p_declared_size, 0) <= 0 or p_declared_size > 10485760 then
    return jsonb_build_object('outcome', 'validation', 'field', 'file_size', 'message', 'Files must be between 1 byte and 10 MB.');
  end if;
  if v_name = '' or char_length(v_name) > 255 then
    return jsonb_build_object('outcome', 'validation', 'field', 'file_name', 'message', 'Enter a file name of at most 255 characters.');
  end if;
  if not exists (
    select 1 from public.patients p
    where p.id = p_patient_id and p.archived_at is null
  ) then
    return jsonb_build_object('outcome', 'validation', 'field', 'patient', 'message', 'Patient is missing or archived.');
  end if;
  if p_visit_id is not null and not exists (
    select 1 from public.visits v
    where v.id = p_visit_id and v.patient_id = p_patient_id
  ) then
    return jsonb_build_object('outcome', 'validation', 'field', 'visit', 'message', 'Visit does not belong to this patient.');
  end if;

  select * into v_existing
  from public.patient_files pf
  where pf.uploaded_by = v_uid
    and pf.operation_id = p_operation_id;

  if found then
    return jsonb_build_object(
      'outcome', 'ok',
      'file_id', v_existing.id,
      'storage_path', v_existing.storage_path,
      'upload_status', v_existing.upload_status,
      'reused', true
    );
  end if;

  v_path := p_patient_id::text || '/' || v_file_id::text || '.' || v_ext;

  begin
    insert into public.patient_files (
      id, patient_id, visit_id, category, original_file_name, storage_path,
      mime_type, file_size, description, upload_status, operation_id, reserved_at
    ) values (
      v_file_id, p_patient_id, p_visit_id, p_category,
      regexp_replace(v_name, '^.*[\\/]', ''), v_path,
      p_mime_type, p_declared_size,
      nullif(btrim(coalesce(p_description, '')), ''),
      'reserved', p_operation_id, now()
    );
  exception when unique_violation then
    select * into v_existing
    from public.patient_files pf
    where pf.uploaded_by = v_uid
      and pf.operation_id = p_operation_id;
    if not found then
      raise;
    end if;
    return jsonb_build_object(
      'outcome', 'ok',
      'file_id', v_existing.id,
      'storage_path', v_existing.storage_path,
      'upload_status', v_existing.upload_status,
      'reused', true
    );
  end;

  return jsonb_build_object(
    'outcome', 'ok',
    'file_id', v_file_id,
    'storage_path', v_path,
    'upload_status', 'reserved',
    'reused', false
  );
end;
$$;

revoke execute on function public.reserve_patient_file(uuid, uuid, text, text, text, bigint, text, uuid) from public, anon;
grant execute on function public.reserve_patient_file(uuid, uuid, text, text, text, bigint, text, uuid) to authenticated;

-- Shared object verification used by stage/finalize.
create or replace function internal.verify_patient_file_object(
  p_storage_path text,
  out o_mime text,
  out o_size bigint,
  out o_found boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  select nullif(o.metadata->>'mimetype', ''),
         nullif(o.metadata->>'size', '')::bigint,
         true
  into o_mime, o_size, o_found
  from storage.objects o
  where o.bucket_id = 'patient-files'
    and o.name = p_storage_path;
  if not found then
    o_mime := null;
    o_size := null;
    o_found := false;
  end if;
end;
$$;

revoke execute on function internal.verify_patient_file_object(text) from public, anon, authenticated;

create or replace function public.mark_patient_file_staged(p_file_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.patient_files%rowtype;
  v_mime text;
  v_size bigint;
  v_found boolean;
begin
  if not internal.is_active_clinic_member() then
    raise insufficient_privilege using message = 'Active clinic membership required';
  end if;

  select * into v_row from public.patient_files where id = p_file_id for update;
  if not found then
    return jsonb_build_object('outcome', 'not_found', 'message', 'Patient file not found.');
  end if;
  if v_row.uploaded_by is distinct from v_uid and not internal.is_clinic_admin() then
    return jsonb_build_object('outcome', 'forbidden', 'message', 'Only the uploader or an administrator can stage this file.');
  end if;
  if v_row.upload_status = 'staged' then
    return jsonb_build_object('outcome', 'ok', 'file_id', v_row.id, 'upload_status', 'staged');
  end if;
  if v_row.upload_status <> 'reserved' then
    return jsonb_build_object('outcome', 'validation', 'field', 'status', 'message', 'Only a reserved file can be staged.');
  end if;

  select o_mime, o_size, o_found into v_mime, v_size, v_found
  from internal.verify_patient_file_object(v_row.storage_path);

  if not coalesce(v_found, false) then
    return jsonb_build_object('outcome', 'validation', 'field', 'upload', 'message', 'The uploaded file was not found. Retry the upload.');
  end if;
  if internal.patient_file_extension(v_mime) is null or coalesce(v_size, 0) <= 0 or v_size > 10485760 then
    return jsonb_build_object('outcome', 'validation', 'field', 'file', 'message', 'The uploaded file failed the type or size check.');
  end if;

  update public.patient_files
  set upload_status = 'staged',
      staged_at = now(),
      mime_type = v_mime,
      file_size = v_size
  where id = p_file_id;

  return jsonb_build_object('outcome', 'ok', 'file_id', p_file_id, 'upload_status', 'staged');
end;
$$;

revoke execute on function public.mark_patient_file_staged(uuid) from public, anon;
grant execute on function public.mark_patient_file_staged(uuid) to authenticated;

-- The legacy finalize/archive RPCs returned void; the new protocol returns a
-- typed outcome, so recreate them rather than replacing in place.
drop function if exists public.finalize_patient_file(uuid);
drop function if exists public.archive_patient_file(uuid, text);

create or replace function public.finalize_patient_file(p_file_id uuid)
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
  v_row public.patient_files%rowtype;
  v_mime text;
  v_size bigint;
  v_found boolean;
begin
  if not internal.is_active_clinic_member() then
    raise insufficient_privilege using message = 'Active clinic membership required';
  end if;

  select * into v_row from public.patient_files where id = p_file_id for update;
  if not found then
    return jsonb_build_object('outcome', 'not_found', 'message', 'Patient file not found.');
  end if;
  if v_row.uploaded_by is distinct from v_uid and not internal.is_clinic_admin() then
    return jsonb_build_object('outcome', 'forbidden', 'message', 'Only the uploader or an administrator can finalize this file.');
  end if;
  if v_row.upload_status = 'finalized' then
    return jsonb_build_object('outcome', 'ok', 'file_id', v_row.id, 'upload_status', 'finalized');
  end if;
  if v_row.upload_status not in ('reserved', 'staged') then
    return jsonb_build_object('outcome', 'validation', 'field', 'status', 'message', 'Only reserved or staged files can be finalized.');
  end if;

  select o_mime, o_size, o_found into v_mime, v_size, v_found
  from internal.verify_patient_file_object(v_row.storage_path);

  if not coalesce(v_found, false) then
    return jsonb_build_object('outcome', 'validation', 'field', 'upload', 'message', 'The uploaded file was not found. Retry the upload.');
  end if;
  if internal.patient_file_extension(v_mime) is null or coalesce(v_size, 0) <= 0 or v_size > 10485760 then
    return jsonb_build_object('outcome', 'validation', 'field', 'file', 'message', 'The uploaded file failed the type or size check.');
  end if;
  if v_mime is distinct from v_row.mime_type then
    return jsonb_build_object('outcome', 'validation', 'field', 'file', 'message', 'The uploaded file type does not match the reservation.');
  end if;

  update public.patient_files
  set upload_status = 'finalized',
      staged_at = coalesce(staged_at, now()),
      finalized_at = now(),
      mime_type = v_mime,
      file_size = v_size
  where id = p_file_id;

  perform internal.log_audit_event(
    v_uid,
    v_role,
    'patient_file_finalized',
    'patient_files',
    p_file_id::text,
    jsonb_build_object('patient_id', v_row.patient_id, 'file_size', v_size)
  );

  return jsonb_build_object('outcome', 'ok', 'file_id', p_file_id, 'upload_status', 'finalized');
end;
$$;

revoke execute on function public.finalize_patient_file(uuid) from public, anon;
grant execute on function public.finalize_patient_file(uuid) to authenticated;

create or replace function public.archive_patient_file(
  p_file_id uuid,
  p_reason text default null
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
    else 'admin'
  end;
  v_row public.patient_files%rowtype;
begin
  if not internal.is_clinic_admin() then
    raise insufficient_privilege using message = 'Administrator access required';
  end if;

  select * into v_row from public.patient_files where id = p_file_id for update;
  if not found then
    return jsonb_build_object('outcome', 'not_found', 'message', 'Patient file not found.');
  end if;
  if v_row.upload_status = 'archived' then
    return jsonb_build_object('outcome', 'ok', 'file_id', v_row.id, 'upload_status', 'archived');
  end if;
  if v_row.upload_status <> 'finalized' then
    return jsonb_build_object('outcome', 'validation', 'field', 'status', 'message', 'Only finalized files can be archived.');
  end if;

  update public.patient_files
  set upload_status = 'archived',
      archived_at = now(),
      archived_by = v_uid
  where id = p_file_id;

  perform internal.log_audit_event(
    v_uid,
    v_role,
    'patient_file_archived',
    'patient_files',
    p_file_id::text,
    jsonb_build_object('patient_id', v_row.patient_id, 'reason', nullif(btrim(coalesce(p_reason, '')), ''))
  );

  return jsonb_build_object('outcome', 'ok', 'file_id', p_file_id, 'upload_status', 'archived');
end;
$$;

revoke execute on function public.archive_patient_file(uuid, text) from public, anon;
grant execute on function public.archive_patient_file(uuid, text) to authenticated;

-- 5) Durable deletion requests ------------------------------------------------
create table if not exists internal.patient_file_deletions (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null unique,
  patient_id uuid,
  storage_path text not null,
  requested_by uuid references auth.users(id) on delete set null,
  reason text,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'completed', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  locked_until timestamptz,
  worker_token uuid,
  last_error text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table internal.patient_file_deletions enable row level security;
revoke all on internal.patient_file_deletions from public, anon, authenticated;

create index if not exists patient_file_deletions_ready_idx
  on internal.patient_file_deletions (status, available_at, created_at);

create or replace function public.request_patient_file_deletion(
  p_file_id uuid,
  p_reason text default null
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
  v_row public.patient_files%rowtype;
  v_job_id uuid;
begin
  if not internal.is_active_clinic_member() then
    raise insufficient_privilege using message = 'Active clinic membership required';
  end if;

  select * into v_row from public.patient_files where id = p_file_id for update;
  if not found then
    return jsonb_build_object('outcome', 'not_found', 'message', 'Patient file not found.');
  end if;

  if v_row.upload_status = 'deletion_pending' then
    select j.id into v_job_id from internal.patient_file_deletions j where j.file_id = p_file_id;
    return jsonb_build_object('outcome', 'ok', 'file_id', p_file_id, 'deletion_job_id', v_job_id, 'upload_status', 'deletion_pending', 'reused', true);
  end if;

  if not (
    internal.is_clinic_admin()
    or (v_row.uploaded_by = v_uid and v_row.upload_status in ('reserved', 'staged'))
  ) then
    return jsonb_build_object('outcome', 'forbidden', 'message', 'Only an administrator can delete a finalized file, and staff can only delete their own staged uploads.');
  end if;

  insert into internal.patient_file_deletions (
    file_id, patient_id, storage_path, requested_by, reason
  ) values (
    p_file_id, v_row.patient_id, v_row.storage_path, v_uid,
    nullif(btrim(coalesce(p_reason, '')), '')
  )
  on conflict (file_id) do nothing
  returning id into v_job_id;

  if v_job_id is null then
    select j.id into v_job_id from internal.patient_file_deletions j where j.file_id = p_file_id;
  end if;

  update public.patient_files
  set upload_status = 'deletion_pending'
  where id = p_file_id;

  perform internal.log_audit_event(
    v_uid,
    v_role,
    'patient_file_deletion_requested',
    'patient_files',
    p_file_id::text,
    jsonb_build_object('patient_id', v_row.patient_id, 'deletion_job_id', v_job_id)
  );

  return jsonb_build_object(
    'outcome', 'ok',
    'file_id', p_file_id,
    'deletion_job_id', v_job_id,
    'upload_status', 'deletion_pending',
    'reused', false
  );
end;
$$;

revoke execute on function public.request_patient_file_deletion(uuid, text) from public, anon;
grant execute on function public.request_patient_file_deletion(uuid, text) to authenticated;

-- Remove the direct client deletion RPCs. Deletion now flows through the
-- durable request above and a service-side worker.
drop function if exists public.delete_own_unfinalized_patient_file(uuid);
drop function if exists public.delete_patient_file_admin(uuid, text);

-- 6) Service-side worker RPCs (lease fenced) ---------------------------------
create or replace function public.claim_patient_file_deletion_jobs(p_limit integer default 10)
returns table (
  id uuid,
  file_id uuid,
  patient_id uuid,
  storage_path text,
  attempts integer,
  worker_token uuid
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  return query
  with ready as (
    select j.id
    from internal.patient_file_deletions j
    where j.status in ('pending', 'processing')
      and j.available_at <= now()
      and (j.locked_until is null or j.locked_until < now())
    order by j.available_at, j.created_at, j.id
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 10), 50))
  )
  update internal.patient_file_deletions j
  set status = 'processing',
      attempts = j.attempts + 1,
      locked_until = now() + interval '3 minutes',
      worker_token = gen_random_uuid(),
      last_error = null
  from ready
  where j.id = ready.id
  returning j.id, j.file_id, j.patient_id, j.storage_path, j.attempts, j.worker_token;
end;
$$;

create or replace function public.complete_patient_file_deletion(
  p_job_id uuid,
  p_worker_token uuid,
  p_object_missing boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job internal.patient_file_deletions%rowtype;
begin
  perform internal.assert_service_role();

  update internal.patient_file_deletions j
  set status = 'completed',
      completed_at = now(),
      locked_until = null
  where j.id = p_job_id
    and j.worker_token = p_worker_token
    and j.status = 'processing'
  returning * into v_job;

  if v_job.id is null then
    return false;
  end if;

  delete from public.patient_files
  where id = v_job.file_id
    and upload_status = 'deletion_pending';

  perform internal.log_audit_event(
    v_job.requested_by,
    'deletion_worker',
    'patient_file_deleted',
    'patient_files',
    v_job.file_id::text,
    jsonb_build_object(
      'patient_id', v_job.patient_id,
      'object_missing', coalesce(p_object_missing, false),
      'deletion_job_id', v_job.id
    )
  );

  return true;
end;
$$;

create or replace function public.fail_patient_file_deletion_job(
  p_job_id uuid,
  p_worker_token uuid,
  p_error text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job internal.patient_file_deletions%rowtype;
  v_terminal boolean;
begin
  perform internal.assert_service_role();

  update internal.patient_file_deletions j
  set attempts = j.attempts,
      status = case when j.attempts >= 5 then 'failed' else 'pending' end,
      available_at = now() + make_interval(secs => least(300, 15 * power(2, j.attempts)::int)),
      locked_until = null,
      worker_token = null,
      last_error = left(coalesce(p_error, 'unknown error'), 500)
  where j.id = p_job_id
    and j.worker_token = p_worker_token
    and j.status = 'processing'
  returning * into v_job;

  if v_job.id is null then
    return false;
  end if;

  v_terminal := v_job.status = 'failed';
  if v_terminal then
    perform internal.log_audit_event(
      v_job.requested_by,
      'deletion_worker',
      'patient_file_deletion_failed',
      'patient_files',
      v_job.file_id::text,
      jsonb_build_object('patient_id', v_job.patient_id, 'attempts', v_job.attempts)
    );
  end if;

  return true;
end;
$$;

revoke execute on function public.claim_patient_file_deletion_jobs(integer) from public, anon, authenticated;
revoke execute on function public.complete_patient_file_deletion(uuid, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.fail_patient_file_deletion_job(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.claim_patient_file_deletion_jobs(integer) to service_role;
grant execute on function public.complete_patient_file_deletion(uuid, uuid, boolean) to service_role;
grant execute on function public.fail_patient_file_deletion_job(uuid, uuid, text) to service_role;

-- 7) Reconciliation RPCs (service-only, bounded) ------------------------------
create or replace function public.list_expired_patient_file_reservations(
  p_grace_minutes integer default 1440,
  p_limit integer default 50
)
returns table (
  file_id uuid,
  patient_id uuid,
  storage_path text,
  reserved_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();
  return query
    select pf.id, pf.patient_id, pf.storage_path, pf.reserved_at
    from public.patient_files pf
    where pf.upload_status = 'reserved'
      and pf.reserved_at < now() - make_interval(mins => greatest(1, coalesce(p_grace_minutes, 1440)))
    order by pf.reserved_at
    limit greatest(1, least(coalesce(p_limit, 50), 200));
end;
$$;

create or replace function public.list_patient_files_for_integrity(
  p_limit integer default 200
)
returns table (
  file_id uuid,
  patient_id uuid,
  storage_path text,
  upload_status text,
  staged_at timestamptz,
  finalized_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();
  return query
    select pf.id, pf.patient_id, pf.storage_path, pf.upload_status, pf.staged_at, pf.finalized_at
    from public.patient_files pf
    where pf.upload_status in ('staged', 'finalized', 'archived')
    order by pf.created_at
    limit greatest(1, least(coalesce(p_limit, 200), 1000));
end;
$$;

create or replace function public.find_patient_file_paths(p_paths text[])
returns table (storage_path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();
  return query
    select pf.storage_path
    from public.patient_files pf
    where pf.storage_path = any(coalesce(p_paths, array[]::text[]));
end;
$$;

create or replace function public.enqueue_orphaned_patient_file_deletion(
  p_file_id uuid,
  p_patient_id uuid,
  p_storage_path text,
  p_requested_by uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job_id uuid;
begin
  perform internal.assert_service_role();

  if p_storage_path !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf)$' then
    raise exception 'Invalid patient file storage path';
  end if;

  insert into internal.patient_file_deletions (
    file_id, patient_id, storage_path, requested_by, reason
  ) values (
    p_file_id, p_patient_id, p_storage_path, p_requested_by,
    left(coalesce(p_reason, 'reconciliation'), 200)
  )
  on conflict (file_id) do nothing
  returning id into v_job_id;

  if v_job_id is null then
    select j.id into v_job_id from internal.patient_file_deletions j where j.file_id = p_file_id;
  end if;

  update public.patient_files
  set upload_status = 'deletion_pending'
  where id = p_file_id
    and upload_status = 'reserved';

  return v_job_id;
end;
$$;

revoke execute on function public.list_expired_patient_file_reservations(integer, integer) from public, anon, authenticated;
revoke execute on function public.list_patient_files_for_integrity(integer) from public, anon, authenticated;
revoke execute on function public.find_patient_file_paths(text[]) from public, anon, authenticated;
revoke execute on function public.enqueue_orphaned_patient_file_deletion(uuid, uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.list_expired_patient_file_reservations(integer, integer) to service_role;
grant execute on function public.list_patient_files_for_integrity(integer) to service_role;
grant execute on function public.find_patient_file_paths(text[]) to service_role;
grant execute on function public.enqueue_orphaned_patient_file_deletion(uuid, uuid, text, uuid, text) to service_role;

-- 8) Client write grants are removed; reads stay -----------------------------
revoke insert, update, delete, truncate, references, trigger on public.patient_files from authenticated;
revoke insert (patient_id, visit_id, category, original_file_name, storage_path, mime_type, file_size, description, upload_status) on public.patient_files from authenticated;
grant select on public.patient_files to authenticated;

-- 9) RLS and Storage policies -------------------------------------------------
drop policy if exists "Clinic members read patient_files" on public.patient_files;
create policy "Clinic members read patient_files"
  on public.patient_files for select to authenticated
  using (
    (select internal.is_active_clinic_member())
    and (select internal.can_read_patient_file(upload_status, uploaded_by))
  );

drop policy if exists "Clinic members can read patient files" on storage.objects;
create policy "Clinic members can read patient files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'patient-files'
    and (select internal.is_active_clinic_member())
    and exists (
      select 1 from public.patient_files pf
      where pf.storage_path = name
        and (select internal.can_read_patient_file(pf.upload_status, pf.uploaded_by))
    )
  );

drop policy if exists "Clinic members can upload patient files" on storage.objects;
create policy "Clinic members can upload patient files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'patient-files'
    and (select internal.is_active_clinic_member())
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf)$'
    and exists (
      select 1
      from public.patient_files pf
      join public.patients p on p.id = pf.patient_id
      where pf.storage_path = name
        and pf.uploaded_by = (select auth.uid())
        and pf.upload_status = 'reserved'
        and p.archived_at is null
    )
  );

-- Clients may no longer delete Storage objects. Only the service-side worker,
-- which bypasses RLS with the service role, removes objects through the
-- Storage API.
drop policy if exists "Authorized patient file object delete" on storage.objects;
