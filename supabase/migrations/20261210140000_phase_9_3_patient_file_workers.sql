-- Phase 9.3: Patient file worker scheduling and terminal-failure recovery.
--
-- Addresses G-08 audit finding: patient file workers lack cron scheduling.
-- Adds secure scheduling via pg_cron, terminal-failure recovery RPC, and
-- defensive grace period enforcement.

-- 1) Worker invocation functions (for cron scheduling) -----------------------
create or replace function internal.invoke_patient_file_cleanup_worker()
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
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'dentallife_project_url' limit 1;
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'dentallife_patient_file_worker_secret' limit 1;

  if v_url is null or v_secret is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/patient-file-reconciliation?apply=true&grace_minutes=4320&limit=200',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function internal.invoke_patient_file_reconciliation_worker() from public, anon, authenticated;

-- 2) Cron jobs ---------------------------------------------------------------
-- Hourly cleanup at minute 0
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'dentallife-patient-file-cleanup',
      '0 * * * *',
      'select internal.invoke_patient_file_cleanup_worker();'
    );
  end if;
exception when others then
  null;
end;
$$;

-- Daily reconciliation at 3 AM
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'dentallife-patient-file-reconciliation',
      '0 3 * * *',
      'select internal.invoke_patient_file_reconciliation_worker();'
    );
  end if;
exception when others then
  null;
end;
$$;

-- 3) Terminal-failure recovery RPC -------------------------------------------
create or replace function public.retry_patient_file_deletion(p_job_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated uuid;
begin
  perform internal.assert_service_role();

  update internal.patient_file_deletions
  set status = 'pending',
      attempts = 0,
      available_at = now(),
      locked_until = null,
      worker_token = null,
      last_error = null
  where id = p_job_id
    and status = 'failed'
  returning id into v_updated;

  return v_updated is not null;
end;
$$;

revoke execute on function public.retry_patient_file_deletion(uuid) from public, anon, authenticated;
grant execute on function public.retry_patient_file_deletion(uuid) to service_role;
