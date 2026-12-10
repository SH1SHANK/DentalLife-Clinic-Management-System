create or replace function public.record_worker_telemetry(
  p_component text,
  p_event text,
  p_severity text default 'info',
  p_request_id text default null,
  p_outcome text default null,
  p_duration_ms integer default null,
  p_error_class text default null,
  p_metrics jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform internal.assert_service_role();

  -- Older deployed workers can keep calling this RPC during the cutover.
  if p_severity is null or p_severity not in ('warn', 'error') then
    return null;
  end if;

  insert into internal.worker_telemetry (
    component, event, severity, request_id, outcome, duration_ms, error_class, metrics
  ) values (
    left(coalesce(nullif(btrim(p_component), ''), 'unknown'), 80),
    left(coalesce(nullif(btrim(p_event), ''), 'unknown'), 120),
    p_severity,
    nullif(left(btrim(coalesce(p_request_id, '')), 120), ''),
    nullif(left(btrim(coalesce(p_outcome, '')), 60), ''),
    case when p_duration_ms >= 0 then p_duration_ms end,
    nullif(left(btrim(coalesce(p_error_class, '')), 80), ''),
    internal.sanitize_telemetry_metrics(p_metrics)
  )
  returning id into v_id;

  return v_id;
end;
$$;

create function internal.dispatch_worker(p_path text, p_secret_name text, p_timeout_ms integer)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_missing text[];
  v_request_id text := gen_random_uuid()::text;
begin
  select max(nullif(btrim(decrypted_secret), '')) filter (where name = 'dentallife_project_url'),
         max(nullif(btrim(decrypted_secret), '')) filter (where name = p_secret_name)
  into v_url, v_secret
  from vault.decrypted_secrets
  where name in ('dentallife_project_url', p_secret_name);

  if v_url is null or v_secret is null then
    v_missing := array_remove(array[
      case when v_url is null then 'dentallife_project_url' end,
      case when v_secret is null then p_secret_name end
    ], null);
    insert into internal.worker_telemetry (component, event, severity, request_id, outcome, error_class, metrics)
    values ('cron-scheduler', 'scheduler_skipped_missing_vault_config', 'warn', v_request_id,
      'skipped', 'missing_vault_config',
      jsonb_build_object('worker', split_part(p_path, '?', 1), 'missing_secrets', v_missing));
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/' || p_path,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-worker-secret', v_secret, 'x-request-id', v_request_id),
    body := '{}'::jsonb,
    timeout_milliseconds := p_timeout_ms
  );
end;
$$;

revoke execute on function internal.dispatch_worker(text, text, integer) from public, anon, authenticated;

create or replace function internal.invoke_google_calendar_worker()
returns void language sql security definer set search_path = ''
as $$
  select internal.dispatch_worker('google-calendar-worker', 'dentallife_google_worker_secret', 10000);
$$;

create or replace function internal.invoke_patient_file_cleanup_worker()
returns void language sql security definer set search_path = ''
as $$
  select internal.dispatch_worker('patient-file-cleanup', 'dentallife_patient_file_worker_secret', 30000);
$$;

create or replace function internal.invoke_patient_file_reconciliation_worker()
returns void language sql security definer set search_path = ''
as $$
  select internal.dispatch_worker(
    'patient-file-reconciliation?apply=false&grace_minutes=4320&limit=200',
    'dentallife_patient_file_worker_secret', 60000
  );
$$;
