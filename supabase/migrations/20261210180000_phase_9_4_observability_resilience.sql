-- Phase 9.4: Backend Observability, Telemetry, Diagnostics, and Resilience
--
-- 1. Separate disposable operational telemetry (internal.worker_telemetry) from
--    clinical audit history (internal.audit_logs), with bounded retention.
-- 2. Propagate x-request-id correlation IDs from pg_cron/pg_net schedulers to
--    workers and make missing Vault config observable across all 3 workers.
-- 3. Add bounded jitter to patient_file_deletions exponential backoff.
-- 4. Provide read-only admin operational diagnostics RPC (get_operational_diagnostics).

-- 1) Operational telemetry table with bounded retention ----------------------
create table if not exists internal.worker_telemetry (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  component text not null,
  event text not null,
  severity text not null check (severity in ('info', 'warn', 'error')),
  request_id text,
  outcome text,
  duration_ms integer,
  error_class text,
  metrics jsonb not null default '{}'::jsonb
);

alter table internal.worker_telemetry enable row level security;
revoke all on internal.worker_telemetry from public, anon, authenticated;

create index if not exists worker_telemetry_occurred_idx
  on internal.worker_telemetry (occurred_at desc);
create index if not exists worker_telemetry_component_idx
  on internal.worker_telemetry (component, occurred_at desc);
create index if not exists worker_telemetry_request_idx
  on internal.worker_telemetry (request_id)
  where request_id is not null;

create or replace function internal.sanitize_telemetry_metrics(p_metrics jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_result jsonb := '{}'::jsonb;
  v_key text;
  v_val jsonb;
begin
  if p_metrics is null or jsonb_typeof(p_metrics) <> 'object' then
    return '{}'::jsonb;
  end if;

  for v_key, v_val in select * from jsonb_each(p_metrics) loop
    if v_key ~* '(authorization|apikey|api_key|token|secret|password|email|phone|cookie|credential|diagnosis|complaint|clinical)' then
      v_result := v_result || jsonb_build_object(v_key, '[redacted]');
    else
      v_result := v_result || jsonb_build_object(v_key, v_val);
    end if;
  end loop;

  return v_result;
end;
$$;

revoke execute on function internal.sanitize_telemetry_metrics(jsonb) from public, anon, authenticated;

create or replace function internal.prune_worker_telemetry(
  p_retention_days integer default 30,
  p_max_rows integer default 50000
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted_age integer := 0;
  v_deleted_cap integer := 0;
begin
  delete from internal.worker_telemetry
  where occurred_at < now() - make_interval(days => greatest(1, coalesce(p_retention_days, 30)));
  get diagnostics v_deleted_age = row_count;

  with excess as (
    select id
    from internal.worker_telemetry
    order by occurred_at desc, id desc
    offset greatest(100, coalesce(p_max_rows, 50000))
  )
  delete from internal.worker_telemetry t
  using excess e
  where t.id = e.id;
  get diagnostics v_deleted_cap = row_count;

  return v_deleted_age + v_deleted_cap;
end;
$$;

revoke execute on function internal.prune_worker_telemetry(integer, integer) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'dentallife-prune-worker-telemetry',
      '15 4 * * *',
      'select internal.prune_worker_telemetry(30, 50000);'
    );
  end if;
exception when others then
  null;
end;
$$;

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
  v_severity text := case when p_severity in ('info', 'warn', 'error') then p_severity else 'info' end;
begin
  perform internal.assert_service_role();

  insert into internal.worker_telemetry (
    component, event, severity, request_id, outcome, duration_ms, error_class, metrics
  ) values (
    left(coalesce(nullif(btrim(p_component), ''), 'unknown'), 80),
    left(coalesce(nullif(btrim(p_event), ''), 'unknown'), 120),
    v_severity,
    nullif(left(btrim(coalesce(p_request_id, '')), 120), ''),
    nullif(left(btrim(coalesce(p_outcome, '')), 60), ''),
    case when p_duration_ms is not null and p_duration_ms >= 0 then p_duration_ms else null end,
    nullif(left(btrim(coalesce(p_error_class, '')), 80), ''),
    internal.sanitize_telemetry_metrics(p_metrics)
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.record_worker_telemetry(text, text, text, text, text, integer, text, jsonb) from public, anon, authenticated;
grant execute on function public.record_worker_telemetry(text, text, text, text, text, integer, text, jsonb) to service_role;

-- 2) Correlation ID propagation & missing Vault observability in schedulers --
create or replace function internal.invoke_google_calendar_worker()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_missing text[] := array[]::text[];
  v_request_id text := gen_random_uuid()::text;
  v_net_id bigint;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'dentallife_project_url' limit 1;
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'dentallife_google_worker_secret' limit 1;

  if v_url is null or btrim(v_url) = '' then
    v_missing := array_append(v_missing, 'dentallife_project_url');
  end if;
  if v_secret is null or btrim(v_secret) = '' then
    v_missing := array_append(v_missing, 'dentallife_google_worker_secret');
  end if;

  if cardinality(v_missing) > 0 then
    raise warning 'Google Calendar worker skipped: missing vault secret(s): %', array_to_string(v_missing, ', ');
    insert into internal.worker_telemetry (
      component, event, severity, request_id, outcome, error_class, metrics
    ) values (
      'cron-scheduler',
      'scheduler_skipped_missing_vault_config',
      'warn',
      v_request_id,
      'skipped',
      'missing_vault_config',
      jsonb_build_object('worker', 'google-calendar-worker', 'missing_secrets', v_missing)
    );
    return;
  end if;

  select net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/google-calendar-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-worker-secret', v_secret,
      'x-request-id', v_request_id
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  ) into v_net_id;

  insert into internal.worker_telemetry (
    component, event, severity, request_id, outcome, metrics
  ) values (
    'cron-scheduler',
    'scheduler_dispatched',
    'info',
    v_request_id,
    'dispatched',
    jsonb_build_object('worker', 'google-calendar-worker', 'net_request_id', v_net_id)
  );
end;
$$;

revoke execute on function internal.invoke_google_calendar_worker() from public, anon, authenticated;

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
  v_request_id text := gen_random_uuid()::text;
  v_net_id bigint;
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
    insert into internal.worker_telemetry (
      component, event, severity, request_id, outcome, error_class, metrics
    ) values (
      'cron-scheduler',
      'scheduler_skipped_missing_vault_config',
      'warn',
      v_request_id,
      'skipped',
      'missing_vault_config',
      jsonb_build_object('worker', 'patient-file-cleanup', 'missing_secrets', v_missing)
    );
    return;
  end if;

  select net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/patient-file-cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-worker-secret', v_secret,
      'x-request-id', v_request_id
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  ) into v_net_id;

  insert into internal.worker_telemetry (
    component, event, severity, request_id, outcome, metrics
  ) values (
    'cron-scheduler',
    'scheduler_dispatched',
    'info',
    v_request_id,
    'dispatched',
    jsonb_build_object('worker', 'patient-file-cleanup', 'net_request_id', v_net_id)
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
  v_request_id text := gen_random_uuid()::text;
  v_net_id bigint;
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
    insert into internal.worker_telemetry (
      component, event, severity, request_id, outcome, error_class, metrics
    ) values (
      'cron-scheduler',
      'scheduler_skipped_missing_vault_config',
      'warn',
      v_request_id,
      'skipped',
      'missing_vault_config',
      jsonb_build_object('worker', 'patient-file-reconciliation', 'missing_secrets', v_missing)
    );
    return;
  end if;

  select net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/patient-file-reconciliation?apply=false&grace_minutes=4320&limit=200',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-worker-secret', v_secret,
      'x-request-id', v_request_id
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  ) into v_net_id;

  insert into internal.worker_telemetry (
    component, event, severity, request_id, outcome, metrics
  ) values (
    'cron-scheduler',
    'scheduler_dispatched',
    'info',
    v_request_id,
    'dispatched',
    jsonb_build_object('worker', 'patient-file-reconciliation', 'net_request_id', v_net_id)
  );
end;
$$;

revoke execute on function internal.invoke_patient_file_reconciliation_worker() from public, anon, authenticated;

-- 3) Add bounded jitter to patient_file_deletions retry backoff ------------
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
  v_base_secs integer;
  v_jitter_secs integer;
  v_delay_secs integer;
begin
  perform internal.assert_service_role();

  update internal.patient_file_deletions j
  set attempts = j.attempts,
      status = case when j.attempts >= 5 then 'failed' else 'pending' end,
      available_at = now() + make_interval(
        secs => least(
          300,
          (15 * power(2, j.attempts)::int) +
          floor(random() * greatest(1, least(75, (15 * power(2, j.attempts)::int) / 4)))::int
        )
      ),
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

revoke execute on function public.fail_patient_file_deletion_job(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.fail_patient_file_deletion_job(uuid, uuid, text) to service_role;

-- 4) Read-only administrative operational diagnostics RPC --------------------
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
  perform internal.assert_service_role();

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

revoke execute on function public.get_operational_diagnostics(uuid) from public, anon, authenticated;
grant execute on function public.get_operational_diagnostics(uuid) to service_role;

comment on function public.get_operational_diagnostics(uuid) is
  'Read-only administrative operational diagnostics snapshot. Requires service_role and an active clinic administrator. Exposes no secrets or clinical/patient PII.';
