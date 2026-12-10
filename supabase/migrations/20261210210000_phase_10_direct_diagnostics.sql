create or replace function public.get_operational_diagnostics(
  p_actor_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_has_url boolean := false;
  v_has_google_secret boolean := false;
  v_has_file_secret boolean := false;
  v_missing_vault text[] := array[]::text[];
  v_gc_conn jsonb;
  v_gc_queue jsonb;
  v_pf_queue jsonb;
  v_pf_recon jsonb;
  v_schedulers jsonb;
  v_http_delivery jsonb;
  v_recent_telemetry jsonb;
  v_alerts jsonb := '[]'::jsonb;
  v_gc_depth integer := 0;
  v_gc_expired integer := 0;
  v_pf_depth integer := 0;
  v_pf_expired integer := 0;
  v_pf_terminal integer := 0;
  v_http_failures integer := 0;
begin
  if auth.role() is distinct from 'service_role' and p_actor_id is distinct from auth.uid() then
    raise sqlstate 'PT403' using message = 'Active clinic authorization required.';
  end if;

  if p_actor_id is null then
    raise sqlstate 'PT403' using message = 'Active clinic authorization required.';
  end if;

  select m.role into v_role
  from public.clinic_members m
  join auth.users u on u.id = m.user_id
  where m.user_id = p_actor_id
    and m.clinic_id = '00000000-0000-0000-0000-000000000001'
    and m.status = 'active'
    and m.role in ('admin', 'super_admin')
    and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= clock_timestamp());

  if v_role is null then
    raise sqlstate 'PT403' using message = 'Active clinic authorization required.';
  end if;

  -- Vault configuration readiness (names/booleans only, never secret values)
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'dentallife_project_url' and nullif(btrim(decrypted_secret), '') is not null
  ) into v_has_url;
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'dentallife_google_worker_secret' and nullif(btrim(decrypted_secret), '') is not null
  ) into v_has_google_secret;
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'dentallife_patient_file_worker_secret' and nullif(btrim(decrypted_secret), '') is not null
  ) into v_has_file_secret;

  if not v_has_url then
    v_missing_vault := array_append(v_missing_vault, 'dentallife_project_url');
  end if;
  if not v_has_google_secret then
    v_missing_vault := array_append(v_missing_vault, 'dentallife_google_worker_secret');
  end if;
  if not v_has_file_secret then
    v_missing_vault := array_append(v_missing_vault, 'dentallife_patient_file_worker_secret');
  end if;

  -- Google Calendar connection & queue
  select coalesce(
    (select jsonb_build_object(
      'status', c.status,
      'generation', c.generation,
      'backoff_until', c.backoff_until,
      'last_synced_at', c.last_synced_at,
      'last_error', c.last_error
    ) from internal.google_calendar_connections c where c.id = 1),
    jsonb_build_object('status', 'not_connected', 'generation', null, 'backoff_until', null, 'last_synced_at', null, 'last_error', null)
  ) into v_gc_conn;

  select
    count(*)::int,
    count(*) filter (where j.locked_until is not null and j.locked_until < now())::int
  into v_gc_depth, v_gc_expired
  from internal.google_calendar_sync_jobs j;

  select jsonb_build_object(
    'queue_depth', v_gc_depth,
    'oldest_pending_at', (select min(j.available_at) from internal.google_calendar_sync_jobs j),
    'expired_leases', v_gc_expired
  ) into v_gc_queue;

  -- Patient file deletion queue
  select
    count(*) filter (where d.status in ('pending', 'processing'))::int,
    count(*) filter (where d.status = 'processing' and d.locked_until is not null and d.locked_until < now())::int,
    count(*) filter (where d.status = 'failed')::int
  into v_pf_depth, v_pf_expired, v_pf_terminal
  from internal.patient_file_deletions d;

  select jsonb_build_object(
    'queue_depth', v_pf_depth,
    'processing_count', (select count(*)::int from internal.patient_file_deletions d where d.status = 'processing'),
    'oldest_pending_at', (select min(d.available_at) from internal.patient_file_deletions d where d.status = 'pending'),
    'expired_leases', v_pf_expired,
    'terminal_failures', v_pf_terminal
  ) into v_pf_queue;

  -- Reconciliation scan state
  select coalesce(
    (select jsonb_agg(jsonb_build_object(
      'scan_key', s.scan_key,
      'cursor_reserved_at', s.cursor_reserved_at,
      'cursor_id', s.cursor_id,
      'last_run_at', s.last_run_at,
      'last_completed_at', s.last_completed_at
    )) from internal.patient_file_reconciliation_state s),
    '[]'::jsonb
  ) into v_pf_recon;

  -- Scheduler status (pg_cron)
  select coalesce(
    (select jsonb_agg(jsonb_build_object(
      'jobname', j.jobname,
      'schedule', j.schedule,
      'active', j.active,
      'last_status', (
        select r.status from cron.job_run_details r
        where r.jobid = j.jobid
        order by r.start_time desc
        limit 1
      ),
      'last_run_at', (
        select r.start_time from cron.job_run_details r
        where r.jobid = j.jobid
        order by r.start_time desc
        limit 1
      )
    ) order by j.jobname)
    from cron.job j
    where j.jobname like 'dentallife-%'),
    '[]'::jsonb
  ) into v_schedulers;

  -- Recent pg_net HTTP delivery summary (last 24 hours)
  select count(*)::int into v_http_failures
  from net._http_response r
  where r.created >= now() - interval '24 hours'
    and (r.error_msg is not null or coalesce(r.status_code, 0) >= 400 or r.status_code is null);

  select jsonb_build_object(
    'total_24h', (select count(*)::int from net._http_response r where r.created >= now() - interval '24 hours'),
    'failures_24h', v_http_failures,
    'latest_status_code', (select r.status_code from net._http_response r order by r.id desc limit 1),
    'latest_created_at', (select r.created from net._http_response r order by r.id desc limit 1)
  ) into v_http_delivery;

  -- Recent operational telemetry (last 25 entries)
  select coalesce(
    (select jsonb_agg(jsonb_build_object(
      'occurred_at', t.occurred_at,
      'component', t.component,
      'event', t.event,
      'severity', t.severity,
      'request_id', t.request_id,
      'outcome', t.outcome,
      'duration_ms', t.duration_ms,
      'error_class', t.error_class,
      'metrics', t.metrics
    ) order by t.occurred_at desc)
    from (
      select * from internal.worker_telemetry
      where occurred_at >= now() - interval '48 hours'
      order by occurred_at desc
      limit 25
    ) t),
    '[]'::jsonb
  ) into v_recent_telemetry;

  -- Evaluate actionable alerts
  if cardinality(v_missing_vault) > 0 then
    v_alerts := v_alerts || jsonb_build_array(jsonb_build_object(
      'code', 'MISSING_VAULT_CONFIG',
      'severity', 'warn',
      'component', 'cron-scheduler',
      'message', 'Missing Vault secrets: ' || array_to_string(v_missing_vault, ', ')
    ));
  end if;
  if v_pf_terminal > 0 then
    v_alerts := v_alerts || jsonb_build_array(jsonb_build_object(
      'code', 'TERMINAL_DELETION_FAILURES',
      'severity', 'error',
      'component', 'patient-file-cleanup',
      'message', format('%s patient file deletion job(s) in terminal failed state', v_pf_terminal)
    ));
  end if;
  if v_gc_expired > 0 or v_pf_expired > 0 then
    v_alerts := v_alerts || jsonb_build_array(jsonb_build_object(
      'code', 'EXPIRED_LEASES_DETECTED',
      'severity', 'warn',
      'component', 'workers',
      'message', format('Expired worker leases: google_calendar=%s, patient_file=%s', v_gc_expired, v_pf_expired)
    ));
  end if;
  if v_gc_conn->>'status' = 'expired' then
    v_alerts := v_alerts || jsonb_build_array(jsonb_build_object(
      'code', 'GOOGLE_CALENDAR_EXPIRED',
      'severity', 'error',
      'component', 'google-calendar-worker',
      'message', 'Google Calendar OAuth authorization expired or was revoked'
    ));
  elsif (v_gc_conn->>'backoff_until') is not null and (v_gc_conn->>'backoff_until')::timestamptz > now() then
    v_alerts := v_alerts || jsonb_build_array(jsonb_build_object(
      'code', 'GOOGLE_CALENDAR_BACKOFF_ACTIVE',
      'severity', 'warn',
      'component', 'google-calendar-worker',
      'message', 'Google Calendar worker is in connection-level backoff'
    ));
  end if;
  if v_http_failures > 0 then
    v_alerts := v_alerts || jsonb_build_array(jsonb_build_object(
      'code', 'SCHEDULER_HTTP_DELIVERY_FAILED',
      'severity', 'warn',
      'component', 'cron-scheduler',
      'message', format('%s scheduler HTTP delivery failure(s) in the last 24h', v_http_failures)
    ));
  end if;

  return jsonb_build_object(
    'generated_at', now(),
    'alert_thresholds', jsonb_build_object(
      'queue_depth_warn', 50,
      'oldest_pending_minutes_warn', 30,
      'expired_leases_warn', 1,
      'terminal_failures_warn', 1,
      'http_failures_24h_warn', 1
    ),
    'vault_config', jsonb_build_object(
      'google_calendar_ready', v_has_url and v_has_google_secret,
      'patient_files_ready', v_has_url and v_has_file_secret,
      'missing_keys', to_jsonb(v_missing_vault)
    ),
    'schedulers', v_schedulers,
    'http_delivery', v_http_delivery,
    'google_calendar', v_gc_conn || jsonb_build_object('queue', v_gc_queue),
    'patient_file_deletions', v_pf_queue,
    'patient_file_reconciliation', v_pf_recon,
    'recent_telemetry', v_recent_telemetry,
    'active_alerts', v_alerts
  );
end;
$$;

create function public.get_operational_diagnostics()
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.get_operational_diagnostics(auth.uid());
$$;
revoke execute on function public.get_operational_diagnostics() from public, anon, authenticated;
grant execute on function public.get_operational_diagnostics() to authenticated;

drop index if exists internal.worker_telemetry_component_idx;
drop index if exists internal.worker_telemetry_request_idx;
