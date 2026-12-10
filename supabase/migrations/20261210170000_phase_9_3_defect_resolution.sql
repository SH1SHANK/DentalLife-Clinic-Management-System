-- Phase 9.3 Defect Resolution:
-- 1. P0 Authorization: remove nullable/default actor from retry_patient_file_deletion,
--    reject null actors, and reuse Phase 6.1 administrative locking protocol.
-- 2. P0 Reconciliation Safety: enforce deletion eligibility, object identity,
--    reservation expiry, and concurrent upload protection at the mutation boundary.
-- 3. P1 Pagination & Scheduling: fix has_more in paginated RPC, add persistent
--    reconciliation scan state, and make missing Vault configuration observable.

-- 1) P0 Authorization: Harden retry_patient_file_deletion --------------------
drop function if exists public.retry_patient_file_deletion(uuid);
drop function if exists public.retry_patient_file_deletion(uuid, uuid);

create or replace function public.retry_patient_file_deletion(
  p_job_id uuid,
  p_actor_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated uuid;
  v_file_id uuid;
  v_patient_id uuid;
  v_role text;
begin
  -- Serialize with Phase 6.1 administrative mutations and verify service_role.
  perform internal.lock_administrative_clinic();

  if p_actor_id is null then
    raise sqlstate 'PT403' using message = 'Active clinic authorization required.';
  end if;

  -- Lock the actor's membership row and verify active membership, clinic identity,
  -- admin/super_admin role, and Auth account restrictions (not deleted/banned).
  v_role := internal.lock_clinic_actor(p_actor_id, null, true);

  -- Lock the job and verify it is in failed state.
  update internal.patient_file_deletions
  set status = 'pending',
      attempts = 0,
      available_at = now(),
      locked_until = null,
      worker_token = null,
      last_error = null
  where id = p_job_id
    and status = 'failed'
  returning id, file_id, patient_id into v_updated, v_file_id, v_patient_id;

  if v_updated is null then
    return false;
  end if;

  perform internal.log_audit_event(
    p_actor_id,
    v_role,
    'patient_file_deletion_retried',
    'patient_files',
    v_file_id::text,
    jsonb_build_object(
      'patient_id', v_patient_id,
      'deletion_job_id', v_updated,
      'actor_id', p_actor_id
    )
  );

  return true;
end;
$$;

revoke execute on function public.retry_patient_file_deletion(uuid, uuid) from public, anon, authenticated;
grant execute on function public.retry_patient_file_deletion(uuid, uuid) to service_role;

comment on function public.retry_patient_file_deletion(uuid, uuid) is
  'Retries a failed patient file deletion job. Requires service_role and a non-null active clinic administrator (verified via Phase 6.1 locking protocol). Records audit event.';

-- 2) P0 Reconciliation Safety: Mutation-boundary enforcement -----------------
drop function if exists public.enqueue_orphaned_patient_file_deletion(uuid, uuid, text, uuid, text);
drop function if exists public.enqueue_orphaned_patient_file_deletion(uuid, uuid, text, uuid, text, integer);

create or replace function public.enqueue_orphaned_patient_file_deletion(
  p_file_id uuid,
  p_patient_id uuid,
  p_storage_path text,
  p_requested_by uuid,
  p_reason text,
  p_grace_minutes integer default 4320
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job_id uuid;
  v_path_patient_id uuid;
  v_path_file_id uuid;
  v_cutoff timestamptz;
  v_pf public.patient_files%rowtype;
  v_obj_created_at timestamptz;
begin
  perform internal.assert_service_role();

  if p_requested_by is not null then
    perform internal.lock_clinic_actor(p_requested_by, null, true);
  end if;

  if p_file_id is null then
    raise exception 'File ID is required';
  end if;

  if p_storage_path is null or p_storage_path !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf)$' then
    raise exception 'Invalid patient file storage path';
  end if;

  v_path_patient_id := split_part(p_storage_path, '/', 1)::uuid;
  v_path_file_id := split_part(split_part(p_storage_path, '/', 2), '.', 1)::uuid;

  if p_file_id <> v_path_file_id then
    raise exception 'Patient file identity mismatch: file ID does not match storage path';
  end if;

  if p_patient_id is not null and p_patient_id <> v_path_patient_id then
    raise exception 'Patient file identity mismatch: patient ID does not match storage path';
  end if;

  v_cutoff := now() - make_interval(mins => greatest(60, coalesce(p_grace_minutes, 4320)));

  -- Lock any matching metadata row to prevent concurrent stage/finalize races.
  select * into v_pf
  from public.patient_files pf
  where pf.id = p_file_id
     or pf.storage_path = p_storage_path
  order by (pf.id = p_file_id) desc
  limit 1
  for update;

  if found then
    if v_pf.id <> p_file_id
      or v_pf.storage_path <> p_storage_path
      or (p_patient_id is not null and v_pf.patient_id <> p_patient_id) then
      raise exception 'Patient file identity mismatch against existing metadata';
    end if;

    if v_pf.upload_status = 'deletion_pending' then
      select j.id into v_job_id from internal.patient_file_deletions j where j.file_id = p_file_id;
      if v_job_id is not null then
        return v_job_id;
      end if;
    elsif v_pf.upload_status <> 'reserved' then
      raise exception 'Cannot delete staged, finalized, or archived clinical files';
    else
      if v_pf.reserved_at >= v_cutoff then
        raise exception 'Patient file reservation has not expired';
      end if;

      if exists (
        select 1 from storage.objects o
        where o.bucket_id = 'patient-files'
          and o.name = p_storage_path
      ) then
        raise exception 'Cannot delete reservation while storage object exists';
      end if;
    end if;
  else
    -- Orphaned object: if present in storage, enforce grace period on object age.
    select o.created_at into v_obj_created_at
    from storage.objects o
    where o.bucket_id = 'patient-files'
      and o.name = p_storage_path;

    if found and v_obj_created_at >= v_cutoff then
      raise exception 'Orphaned storage object has not exceeded grace period';
    end if;
  end if;

  insert into internal.patient_file_deletions (
    file_id, patient_id, storage_path, requested_by, reason
  ) values (
    p_file_id, coalesce(p_patient_id, v_pf.patient_id), p_storage_path, p_requested_by,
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

revoke execute on function public.enqueue_orphaned_patient_file_deletion(uuid, uuid, text, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.enqueue_orphaned_patient_file_deletion(uuid, uuid, text, uuid, text, integer) to service_role;

-- 3) P1 Pagination: Fix has_more evaluation in paginated RPC ---------------
create or replace function public.list_expired_patient_file_reservations_paginated(
  p_grace_minutes integer default 4320,
  p_limit integer default 50,
  p_cursor_reserved_at timestamptz default null,
  p_cursor_id uuid default null
)
returns table (
  file_id uuid,
  patient_id uuid,
  storage_path text,
  reserved_at timestamptz,
  has_more boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
begin
  perform internal.assert_service_role();

  return query
    with results as (
      select
        pf.id,
        pf.patient_id,
        pf.storage_path,
        pf.reserved_at
      from public.patient_files pf
      where pf.upload_status = 'reserved'
        and pf.reserved_at < now() - make_interval(mins => greatest(60, coalesce(p_grace_minutes, 4320)))
        and (
          p_cursor_reserved_at is null
          or (pf.reserved_at, pf.id) > (
            p_cursor_reserved_at,
            coalesce(p_cursor_id, '00000000-0000-0000-0000-000000000000'::uuid)
          )
        )
      order by pf.reserved_at, pf.id
      limit v_limit + 1
    ),
    limited as (
      select
        r.id,
        r.patient_id,
        r.storage_path,
        r.reserved_at,
        (select count(*) > v_limit from results) as has_more
      from results r
      order by r.reserved_at, r.id
      limit v_limit
    )
    select
      l.id,
      l.patient_id,
      l.storage_path,
      l.reserved_at,
      l.has_more
    from limited l
    order by l.reserved_at, l.id;
end;
$$;

revoke execute on function public.list_expired_patient_file_reservations_paginated(integer, integer, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.list_expired_patient_file_reservations_paginated(integer, integer, timestamptz, uuid) to service_role;

-- 4) P1 Persistent scan progress for reconciliation --------------------------
create table if not exists internal.patient_file_reconciliation_state (
  scan_key text primary key,
  cursor_reserved_at timestamptz,
  cursor_id uuid,
  cursor_text text,
  cursor_offset integer not null default 0,
  last_run_at timestamptz not null default now(),
  last_completed_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table internal.patient_file_reconciliation_state enable row level security;
revoke all on internal.patient_file_reconciliation_state from public, anon, authenticated;

create or replace function public.get_patient_file_reconciliation_state(
  p_scan_key text
)
returns table (
  scan_key text,
  cursor_reserved_at timestamptz,
  cursor_id uuid,
  cursor_text text,
  cursor_offset integer,
  last_run_at timestamptz,
  last_completed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  return query
    select
      s.scan_key,
      s.cursor_reserved_at,
      s.cursor_id,
      s.cursor_text,
      s.cursor_offset,
      s.last_run_at,
      s.last_completed_at
    from internal.patient_file_reconciliation_state s
    where s.scan_key = p_scan_key;
end;
$$;

create or replace function public.save_patient_file_reconciliation_state(
  p_scan_key text,
  p_cursor_reserved_at timestamptz default null,
  p_cursor_id uuid default null,
  p_cursor_text text default null,
  p_cursor_offset integer default 0,
  p_completed boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  if p_scan_key is null or btrim(p_scan_key) = '' then
    raise exception 'Scan key is required';
  end if;

  insert into internal.patient_file_reconciliation_state (
    scan_key,
    cursor_reserved_at,
    cursor_id,
    cursor_text,
    cursor_offset,
    last_run_at,
    last_completed_at,
    updated_at
  ) values (
    p_scan_key,
    case when p_completed then null else p_cursor_reserved_at end,
    case when p_completed then null else p_cursor_id end,
    case when p_completed then null else p_cursor_text end,
    case when p_completed then 0 else greatest(0, coalesce(p_cursor_offset, 0)) end,
    now(),
    case when p_completed then now() else null end,
    now()
  )
  on conflict (scan_key) do update set
    cursor_reserved_at = case when p_completed then null else excluded.cursor_reserved_at end,
    cursor_id = case when p_completed then null else excluded.cursor_id end,
    cursor_text = case when p_completed then null else excluded.cursor_text end,
    cursor_offset = case when p_completed then 0 else excluded.cursor_offset end,
    last_run_at = now(),
    last_completed_at = case when p_completed then now() else internal.patient_file_reconciliation_state.last_completed_at end,
    updated_at = now();
end;
$$;

revoke execute on function public.get_patient_file_reconciliation_state(text) from public, anon, authenticated;
revoke execute on function public.save_patient_file_reconciliation_state(text, timestamptz, uuid, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.get_patient_file_reconciliation_state(text) to service_role;
grant execute on function public.save_patient_file_reconciliation_state(text, timestamptz, uuid, text, integer, boolean) to service_role;

-- 5) P1 Observable missing Vault configuration -------------------------------
create or replace function internal.invoke_patient_file_cleanup_worker()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_missing text[] := array[]::text[];
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'dentallife_project_url' limit 1;
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'dentallife_patient_file_worker_secret' limit 1;

  if v_url is null or btrim(v_url) = '' then
    v_missing := array_append(v_missing, 'dentallife_project_url');
  end if;
  if v_secret is null or btrim(v_secret) = '' then
    v_missing := array_append(v_missing, 'dentallife_patient_file_worker_secret');
  end if;

  if cardinality(v_missing) > 0 then
    raise warning 'Patient file cleanup worker skipped: missing vault secret(s): %', array_to_string(v_missing, ', ');
    perform internal.log_audit_event(
      null,
      'cron_scheduler',
      'patient_file_worker_skipped_missing_vault_config',
      'vault',
      'patient-file-cleanup',
      jsonb_build_object('missing_secrets', v_missing)
    );
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/patient-file-cleanup',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;

revoke execute on function internal.invoke_patient_file_cleanup_worker() from public, anon, authenticated;

create or replace function internal.invoke_patient_file_reconciliation_worker()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_missing text[] := array[]::text[];
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'dentallife_project_url' limit 1;
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'dentallife_patient_file_worker_secret' limit 1;

  if v_url is null or btrim(v_url) = '' then
    v_missing := array_append(v_missing, 'dentallife_project_url');
  end if;
  if v_secret is null or btrim(v_secret) = '' then
    v_missing := array_append(v_missing, 'dentallife_patient_file_worker_secret');
  end if;

  if cardinality(v_missing) > 0 then
    raise warning 'Patient file reconciliation worker skipped: missing vault secret(s): %', array_to_string(v_missing, ', ');
    perform internal.log_audit_event(
      null,
      'cron_scheduler',
      'patient_file_worker_skipped_missing_vault_config',
      'vault',
      'patient-file-reconciliation',
      jsonb_build_object('missing_secrets', v_missing)
    );
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/patient-file-reconciliation?apply=false&grace_minutes=4320&limit=200',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function internal.invoke_patient_file_reconciliation_worker() from public, anon, authenticated;
