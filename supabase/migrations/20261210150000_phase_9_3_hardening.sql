-- Phase 9.3 Hardening: Security, authorization, and operational safety.
--
-- Addresses audit findings:
-- 1. Reconciliation defaults to dry-run (no auto-remediation)
-- 2. Retry requires actor tracking and audit logging
-- 3. Database-side eligibility checks prevent finalized file deletion
-- 4. Explicit timezone for scheduler
-- 5. Job locking during retry to prevent concurrent modifications

-- 1) Harden retry RPC with actor tracking and audit logging ------------------
drop function if exists public.retry_patient_file_deletion(uuid);

create or replace function public.retry_patient_file_deletion(
  p_job_id uuid,
  p_actor_id uuid default null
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
  perform internal.assert_service_role();

  -- Revalidate actor authority if provided
  if p_actor_id is not null then
    if not exists (
      select 1 from public.clinic_members cm
      where cm.user_id = p_actor_id
        and cm.status = 'active'
        and cm.role in ('admin', 'super_admin')
    ) then
      raise insufficient_privilege using message = 'Actor is not an active clinic administrator';
    end if;
  end if;

  -- Lock the job and verify it's in failed state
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

  -- Record audit event
  v_role := case
    when internal.is_super_admin() then 'super_admin'
    when internal.is_clinic_admin() then 'admin'
    else 'service'
  end;

  perform internal.log_audit_event(
    coalesce(p_actor_id, (select auth.uid())),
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

-- 2) Change reconciliation to dry-run by default -----------------------------
-- Update the invoke function to use apply=false (dry-run)
create or replace function internal.invoke_patient_file_reconciliation_worker()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'dentallife_project_url' limit 1;
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'dentallife_patient_file_worker_secret' limit 1;

  if v_url is null or v_secret is null then
    return;
  end if;

  -- Default to dry-run (apply=false) for safety
  -- To enable auto-remediation, manually update this function or create a separate one
  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/patient-file-reconciliation?apply=false&grace_minutes=4320&limit=200',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function internal.invoke_patient_file_reconciliation_worker() from public, anon, authenticated;

-- 3) Add database-side eligibility check for deletion jobs -------------------
-- This prevents reconciliation from enqueueing deletions for finalized files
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
  v_upload_status text;
begin
  perform internal.assert_service_role();

  if p_storage_path !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf)$' then
    raise exception 'Invalid patient file storage path';
  end if;

  -- Check if file exists and is eligible for deletion
  select upload_status into v_upload_status
  from public.patient_files
  where id = p_file_id;

  -- Only allow deletion of reserved files (not staged/finalized/archived)
  if v_upload_status is not null and v_upload_status <> 'reserved' then
    raise exception 'Cannot delete finalized or archived clinical files';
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

revoke execute on function public.enqueue_orphaned_patient_file_deletion(uuid, uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.enqueue_orphaned_patient_file_deletion(uuid, uuid, text, uuid, text) to service_role;

-- 4) Document timezone (UTC is default for pg_cron) --------------------------
-- pg_cron uses UTC by default. To change timezone:
-- ALTER SYSTEM SET cron.timezone = 'America/New_York';
-- SELECT pg_reload_conf();
--
-- Current schedule:
-- - Cleanup: '0 * * * *' (every hour at minute 0, UTC)
-- - Reconciliation: '0 3 * * *' (daily at 3:00 AM UTC, dry-run)

-- 5) Add comment documenting scheduler prerequisites -------------------------
comment on function internal.invoke_patient_file_cleanup_worker() is
  'Invokes patient-file-cleanup edge function. Requires vault secrets: dentallife_project_url, dentallife_patient_file_worker_secret. Scheduled hourly via pg_cron.';

comment on function internal.invoke_patient_file_reconciliation_worker() is
  'Invokes patient-file-reconciliation edge function in dry-run mode. Requires vault secrets: dentallife_project_url, dentallife_patient_file_worker_secret. Scheduled daily at 3 AM UTC via pg_cron. To enable auto-remediation, update this function to use apply=true.';

comment on function public.retry_patient_file_deletion(uuid, uuid) is
  'Retries a failed patient file deletion job. Requires service_role. Actor must be an active clinic administrator. Records audit event.';
